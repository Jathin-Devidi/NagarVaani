import { useCallback, useEffect, useRef, useState } from 'react'
import axios from 'axios'
import { applySegmentEvent, renderSegmentsText, applyManualTextEdit } from './mergeSegments'

const API_BASE = 'http://localhost:8000'
const WS_BASE = 'ws://localhost:8000'
const SPEECH_TAGS = { te: 'te-IN', hi: 'hi-IN', en: 'en-IN' }

export function useDictation({ langHint = 'auto', appLang = 'en', storeTranscript = false, initialText = '', onSafetyEvent } = {}) {
  const [statusInfo, setStatusInfo] = useState(null)
  const [phase, setPhase] = useState('idle') // 'idle' | 'listening' | 'paused' | 'processing'
  const [segments, setSegments] = useState([])
  const [text, setText] = useState(initialText || '')
  const [level, setLevel] = useState(0)
  const [notice, setNotice] = useState('')
  const [engineUsed, setEngineUsed] = useState('engine_b')
  const [editedAfter, setEditedAfter] = useState(false)

  const wsRef = useRef(null)
  const mediaRecRef = useRef(null)
  const speechRecRef = useRef(null)
  const chunksRef = useRef([])
  const streamRef = useRef(null)
  const ctxRef = useRef(null)
  const analyserRef = useRef(null)
  const rafRef = useRef(null)

  useEffect(() => {
    if (initialText && !text) setText(initialText)
  }, [initialText])

  useEffect(() => {
    axios.get(`${API_BASE}/dictation/status`).then((r) => setStatusInfo(r.data)).catch(() => {})
    return () => stopAllStreams()
  }, [])

  useEffect(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'lang', value: langHint }))
    } else if (speechRecRef.current && phase === 'listening') {
      try { speechRecRef.current.stop() } catch {}
      speechRecRef.current = null
      setTimeout(() => startWebSpeech(null), 80)
    }
  }, [langHint, appLang])

  const stopAllStreams = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    wsRef.current?.close()
    wsRef.current = null
    if (speechRecRef.current) {
      try { speechRecRef.current.stop() } catch {}
      speechRecRef.current = null
    }
    if (mediaRecRef.current && mediaRecRef.current.state !== 'inactive') {
      mediaRecRef.current.stop()
    }
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    if (ctxRef.current && ctxRef.current.state !== 'closed') {
      ctxRef.current.close().catch(() => {})
    }
    setLevel(0)
  }

  const updateFromSegments = useCallback((updater) => {
    setSegments((prev) => {
      const next = updater(prev)
      setText(renderSegmentsText(next))
      return next
    })
  }, [])

  const startLevelMeter = (stream) => {
    try {
      const AC = window.AudioContext || window.webkitAudioContext
      const ctx = new AC()
      if (ctx.state === 'suspended') ctx.resume()
      const src = ctx.createMediaStreamSource(stream)
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 256
      src.connect(analyser)
      ctxRef.current = ctx
      analyserRef.current = analyser

      const data = new Uint8Array(analyser.frequencyBinCount)
      const tick = () => {
        analyser.getByteFrequencyData(data)
        const avg = data.reduce((a, b) => a + b, 0) / data.length
        setLevel(Math.min(100, Math.round((avg / 128) * 100)))
        rafRef.current = requestAnimationFrame(tick)
      }
      tick()
    } catch {
      // level meter optional
    }
  }

  const startWebSpeech = (stream) => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SR) return false
    // Release getUserMedia stream before SpeechRecognition starts to avoid mobile mic contention
    stream?.getTracks().forEach((t) => t.stop())
    const effective = langHint === 'auto' ? appLang : langHint
    const bcp = SPEECH_TAGS[effective] || 'en-IN'
    const rec = new SR()
    rec.lang = bcp
    rec.continuous = true
    rec.interimResults = true
    setEngineUsed('engine_b')

    const checkLocalSafety = (txt) => {
      const low = (txt || '').toLowerCase()
      if (/(live wire|electric|shock|fire|collapse|drown|water entering|into home|కరెంట్|ఇంట్లోకి|మురుగు|बिजली|करंट|घर में|आग)/.test(low)) {
        onSafetyEvent?.({
          type: 'safety',
          emergency: true,
          message: 'Emergency hazard detected in speech. Call 112 immediately.',
          href: 'tel:112',
        })
      }
    }

    let segIdx = 0
    rec.onresult = (evt) => {
      let interim = ''
      for (let i = evt.resultIndex; i < evt.results.length; i++) {
        const res = evt.results[i]
        const transcript = res[0]?.transcript || ''
        if (res.isFinal) {
          segIdx += 1
          const sid = `sr-${segIdx}`
          const clean = transcript.trim()
          if (clean) {
            checkLocalSafety(clean)
            updateFromSegments((prev) => {
              const withoutInterim = prev.filter((s) => s.id !== 'sr-interim')
              return applySegmentEvent(withoutInterim, {
                type: 'final',
                segment_id: sid,
                text: clean,
                lang: effective,
                confidence: res[0]?.confidence || 0.9,
                low_conf_spans: [],
              })
            })
          }
        } else {
          interim += transcript
        }
      }
      if (interim.trim()) {
        updateFromSegments((prev) =>
          applySegmentEvent(prev, {
            type: 'interim',
            segment_id: 'sr-interim',
            text: interim.trim(),
            lang: effective,
          })
        )
      }
    }
    rec.onerror = (e) => {
      if (e.error === 'network' || e.error === 'service-not-allowed') {
        speechRecRef.current = null
        navigator.mediaDevices?.getUserMedia({ audio: true })
          .then((st) => {
            streamRef.current = st
            startLevelMeter(st)
            startMediaRecorder(st)
          })
          .catch(() => setNotice('Voice network unavailable; please type your report.'))
        return
      }
      if (e.error !== 'no-speech' && e.error !== 'aborted') {
        setNotice(`Voice input notice: ${e.error}. You can type directly.`)
      }
    }
    rec.onend = () => {
      setLevel(0)
      setPhase((p) => (p === 'paused' ? 'paused' : 'idle'))
    }
    speechRecRef.current = rec
    rec.start()
    setPhase('listening')
    return true
  }

  const startMediaRecorder = async (stream) => {
    setEngineUsed('engine_c')
    const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : ''
    const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream)
    chunksRef.current = []
    rec.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunksRef.current.push(e.data)
    }
    rec.onstop = async () => {
      setPhase('processing')
      const blob = new Blob(chunksRef.current, { type: mime || 'audio/webm' })
      if (blob.size < 500) {
        setPhase('idle')
        return
      }
      const fd = new FormData()
      fd.append('file', blob, mime.includes('mp4') ? 'dictation.mp4' : 'dictation.webm')
      fd.append('lang_hint', langHint === 'auto' ? appLang : langHint)
      try {
        const { data } = await axios.post(`${API_BASE}/dictation/transcribe`, fd)
        if (data.segments?.length) {
          updateFromSegments((prev) => {
            let next = prev
            for (const s of data.segments) {
              next = applySegmentEvent(next, { type: 'final', ...s })
            }
            return next
          })
        } else {
          setNotice('No clear speech detected. You can type or try again.')
        }
        if (data.safety?.emergency) onSafetyEvent?.(data.safety)
      } catch {
        setNotice('Transcription service unavailable; please type your report.')
      } finally {
        setPhase('idle')
      }
    }
    mediaRecRef.current = rec
    rec.start(500)
    setPhase('listening')
  }

  const start = async () => {
    setNotice('')
    const hasSR = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition)
    const hasServerGemini = Boolean(statusInfo?.engines?.engine_a_ws)

    // Fast path: start zero-latency browser SpeechRecognition immediately when server WS isn't active
    if (hasSR && !hasServerGemini) {
      if (startWebSpeech(null)) return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      startLevelMeter(stream)

      if (hasServerGemini && ctxRef.current) {
        try {
          setEngineUsed('engine_a')
          const ws = new WebSocket(`${WS_BASE}/dictation/ws`)
          wsRef.current = ws
          const wsTimer = setTimeout(() => {
            if (ws.readyState !== WebSocket.OPEN) {
              ws.close()
              if (!startWebSpeech(stream)) startMediaRecorder(stream)
            }
          }, 1500)
          ws.onopen = async () => {
            clearTimeout(wsTimer)
            ws.send(JSON.stringify({
              type: 'start',
              lang_hint: langHint,
              consent: { store_transcript: storeTranscript, allow_browser_preview: false },
            }))
            try {
              await ctxRef.current.audioWorklet.addModule(
                new URL('./pcm-worklet.js', import.meta.url).href
              )
              const node = new AudioWorkletNode(ctxRef.current, 'pcm16-processor')
              const src = ctxRef.current.createMediaStreamSource(stream)
              src.connect(node)
              node.port.onmessage = (e) => {
                if (ws.readyState === WebSocket.OPEN) ws.send(e.data)
              }
              setPhase('listening')
            } catch {
              ws.close()
              if (!startWebSpeech(stream)) await startMediaRecorder(stream)
            }
          }
          ws.onmessage = (evt) => {
            const msg = JSON.parse(evt.data)
            if (msg.type === 'interim' || msg.type === 'final') {
              updateFromSegments((prev) => applySegmentEvent(prev, msg))
            } else if (msg.type === 'safety' && msg.emergency) {
              onSafetyEvent?.(msg)
            } else if (msg.type === 'error') {
              setNotice(msg.message || 'Falling back to browser voice recognition.')
            }
          }
          ws.onerror = () => {
            clearTimeout(wsTimer)
            if (!startWebSpeech(stream)) setNotice('Live stream interrupted; please type or retry.')
          }
          ws.onclose = () => {
            clearTimeout(wsTimer)
          }
          return
        } catch {
          // fall through to Web Speech / Engine C
        }
      }

      if (startWebSpeech(stream)) return
      await startMediaRecorder(stream)
    } catch {
      setNotice('Microphone access denied or unavailable. You can type instead.')
      setPhase('idle')
    }
  }

  const pause = () => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'pause' }))
    } else if (speechRecRef.current) {
      setPhase('paused')
      try { speechRecRef.current.stop() } catch {}
      return
    } else if (mediaRecRef.current?.state === 'recording') {
      mediaRecRef.current.pause()
    }
    setPhase('paused')
  }

  const resume = () => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'resume' }))
    } else if (mediaRecRef.current?.state === 'paused') {
      mediaRecRef.current.resume()
    } else {
      start()
      return
    }
    setPhase('listening')
  }

  const stop = () => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'stop' }))
    }
    if (speechRecRef.current) {
      try { speechRecRef.current.stop() } catch {}
      speechRecRef.current = null
    }
    if (mediaRecRef.current && mediaRecRef.current.state !== 'inactive') {
      mediaRecRef.current.stop()
    } else {
      setPhase('idle')
    }
    streamRef.current?.getTracks().forEach((t) => t.stop())
    setLevel(0)
  }

  const undoLast = () => {
    updateFromSegments((prev) => prev.slice(0, -1))
  }

  const handleManualEdit = (newText) => {
    setEditedAfter(true)
    setText(newText)
    setSegments((prev) => applyManualTextEdit(prev, newText))
  }

  const replaceWord = (oldWord, newWord) => {
    const updated = text.replace(oldWord, newWord)
    handleManualEdit(updated)
  }

  return {
    phase,
    text,
    segments,
    level,
    notice,
    engineUsed,
    editedAfter,
    start,
    pause,
    resume,
    stop,
    undoLast,
    handleManualEdit,
    replaceWord,
  }
}
