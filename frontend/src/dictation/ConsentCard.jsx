const CONSENT_I18N = {
  en: {
    title: 'Voice Dictation Consent',
    body: 'Your microphone audio is streamed securely to transcribe your report in Telugu, Hindi, or English. Raw audio is never saved.',
    storeLabel: 'Save transcript text with my case (optional, off by default)',
    accept: 'Allow Microphone & Start',
    cancel: 'Cancel',
  },
  te: {
    title: 'వాయిస్ డిక్టేషన్ అనుమతి',
    body: 'మీ ఫిర్యాదును తెలుగు, హిందీ లేదా ఇంగ్లీష్‌లో టైప్ చేయడానికి మైక్రోఫోన్ ఆడియో సురక్షితంగా ప్రాసెస్ చేయబడుతుంది. అసలు ఆడియో సేవ్ చేయబడదు.',
    storeLabel: 'నా కేసుతో ట్రాన్స్క్రిప్ట్ సేవ్ చేయండి (ఐచ్ఛికం)',
    accept: 'మైక్రోఫోన్ అనుమతించి ప్రారంభించండి',
    cancel: 'రద్దు చేయండి',
  },
  hi: {
    title: 'वॉइस डिक्टेशन अनुमति',
    body: 'तेलुगु, हिंदी या अंग्रेजी में आपकी रिपोर्ट लिखने के लिए माइक्रोफ़ोन ऑडियो सुरक्षित रूप से प्रोसेस किया जाता है। कच्चा ऑडियो कभी सेव नहीं होता।',
    storeLabel: 'मेरे मामले के साथ ट्रांसक्रिप्ट सेव करें (वैकल्पिक)',
    accept: 'माइक्रोफ़ोन की अनुमति दें और शुरू करें',
    cancel: 'रद्द करें',
  },
}

export default function ConsentCard({ lang = 'en', storeTranscript, onToggleStore, onAccept, onCancel }) {
  const t = CONSENT_I18N[lang] || CONSENT_I18N.en
  return (
    <div className="space-y-3 rounded-2xl border border-orange-200 bg-[#fdeee0] p-4 text-xs text-stone-800">
      <p className="text-sm font-bold text-stone-900">{t.title}</p>
      <p className="leading-relaxed text-stone-700">{t.body}</p>
      <label className="flex items-center gap-2 font-medium text-stone-700">
        <input
          type="checkbox"
          checked={storeTranscript}
          onChange={(e) => onToggleStore(e.target.checked)}
          className="h-4 w-4 rounded border-orange-300 text-orange-600"
        />
        {t.storeLabel}
      </label>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onAccept}
          className="rounded-full bg-orange-600 px-4 py-1.5 font-semibold text-white hover:bg-orange-700"
        >
          {t.accept}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-full border border-orange-200 bg-white px-3.5 py-1.5 font-semibold text-stone-700"
        >
          {t.cancel}
        </button>
      </div>
    </div>
  )
}
