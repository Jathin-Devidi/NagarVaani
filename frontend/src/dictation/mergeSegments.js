/**
 * Pure segment-merge helper for voice dictation.
 * Keeps user-edited segments immutable so later finals never overwrite manual edits.
 */
export function applySegmentEvent(segments, event) {
  if (!event || !event.segment_id) return segments

  if (event.type === 'interim') {
    const idx = segments.findIndex((s) => s.id === event.segment_id)
    if (idx >= 0) {
      if (segments[idx].userEdited || !segments[idx].interim) return segments
      const next = [...segments]
      next[idx] = { ...next[idx], text: event.text, lang: event.lang || next[idx].lang }
      return next
    }
    return [
      ...segments,
      {
        id: event.segment_id,
        text: event.text,
        lang: event.lang || 'en',
        interim: true,
        userEdited: false,
        confidence: 1,
        lowConfSpans: [],
      },
    ]
  }

  if (event.type === 'final') {
    const idx = segments.findIndex((s) => s.id === event.segment_id)
    const finalSeg = {
      id: event.segment_id,
      text: event.text,
      lang: event.lang || 'en',
      interim: false,
      userEdited: false,
      confidence: event.confidence ?? 0.9,
      lowConfSpans: event.low_conf_spans || [],
      normalized: event.normalized || null,
    }
    if (idx >= 0) {
      // Protect user-edited or already-finalized duplicate segments
      if (segments[idx].userEdited || !segments[idx].interim) return segments
      const next = [...segments]
      next[idx] = finalSeg
      return next
    }
    return [...segments, finalSeg]
  }

  return segments
}

export function renderSegmentsText(segments) {
  return segments
    .map((s) => (s.text || '').trim())
    .filter(Boolean)
    .join(' ')
}

export function applyManualTextEdit(segments, newText) {
  const trimmed = newText
  return [
    {
      id: `user-${Date.now()}`,
      text: trimmed,
      lang: segments[segments.length - 1]?.lang || 'en',
      interim: false,
      userEdited: true,
      confidence: 1,
      lowConfSpans: [],
    },
  ]
}
