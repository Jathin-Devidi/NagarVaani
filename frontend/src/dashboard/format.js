export const LOCALE_MAP = { en: 'en-IN', te: 'te-IN', hi: 'hi-IN' }

export function formatNum(val, lang = 'en') {
  if (val === null || val === undefined) return 'n/a'
  if (typeof val === 'string') return val
  return new Intl.NumberFormat(LOCALE_MAP[lang] || 'en-IN').format(val)
}

export function formatDate(iso, lang = 'en') {
  if (!iso) return '—'
  try {
    return new Intl.DateTimeFormat(LOCALE_MAP[lang] || 'en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

export const SEVERITY_META = {
  urgent: { label: 'Urgent', icon: '!', badge: 'border-red-200 bg-red-50 text-red-700', color: '#dc2626' },
  high: { label: 'High', icon: '▲', badge: 'border-orange-200 bg-orange-50 text-orange-700', color: '#ea580c' },
  medium: { label: 'Medium', icon: '●', badge: 'border-amber-200 bg-amber-50 text-amber-700', color: '#d97706' },
  low: { label: 'Low', icon: '○', badge: 'border-emerald-200 bg-emerald-50 text-emerald-700', color: '#059669' },
}

// Note: te and hi dashboard labels flagged for native-speaker review in README
export const DASH_I18N = {
  en: {
    community: 'Community View',
    authority: 'Authority View',
    totalReports: 'Total Reports',
    openCases: 'Open Cases',
    familiesAffected: 'Families Affected',
    activeClusters: 'Active Clusters',
    urgentOpen: 'Urgent Open',
    slaBreached: 'SLA Breached',
    verifiedRate: 'Verified Resolution Rate',
    reopenRate: 'Reopen Rate',
    medianFix: 'Median Fix Time',
    viewAsTable: 'View as table',
    viewAsChart: 'View as chart',
  },
  te: {
    community: 'కమ్యూనిటీ వీక్షణ',
    authority: 'అధికారి వీక్షణ',
    totalReports: 'మొత్తం నివేదికలు',
    openCases: 'తెరిచిన కేసులు',
    familiesAffected: 'ప్రభావిత కుటుంబాలు',
    activeClusters: 'యాక్టివ్ క్లస్టర్లు',
    urgentOpen: 'అత్యవసర కేసులు',
    slaBreached: 'SLA దాటినవి',
    verifiedRate: 'ధృవీకరించిన పరిష్కార రేటు',
    reopenRate: 'మళ్ళీ తెరిచిన రేటు',
    medianFix: 'సగటు పరిష్కార సమయం',
    viewAsTable: 'పట్టికగా చూడండి',
    viewAsChart: 'చార్ట్‌గా చూడండి',
  },
  hi: {
    community: 'सामुदायिक दृश्य',
    authority: 'अधिकारी दृश्य',
    totalReports: 'कुल रिपोर्ट',
    openCases: 'खुले मामले',
    familiesAffected: 'प्रभावित परिवार',
    activeClusters: 'सक्रिय क्लस्टर',
    urgentOpen: 'तत्काल खुले मामले',
    slaBreached: 'SLA उल्लंघन',
    verifiedRate: 'सत्यापित समाधान दर',
    reopenRate: 'पुनः खुलने की दर',
    medianFix: 'औसत समाधान समय',
    viewAsTable: 'तालिका देखें',
    viewAsChart: 'चार्ट देखें',
  },
}
