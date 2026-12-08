import { createContext, useContext, useEffect, useState } from 'react'

const TRANSLATIONS = {
  en: {
    brand: 'NagarVaani',
    navDashboard: 'Dashboard',
    navReport: 'Report an Issue',
    navMyReports: 'My Reports',
    navMyComplaints: 'My Complaints',
    navMapView: 'Map View',
    navCommunityMap: 'Community Map',
    navAnalytics: 'Analytics',
    navNotifications: 'Notifications',
    navWhatsApp: 'WhatsApp Agent',
    navOfficer: 'Officer Portal',
    navAdmin: 'Admin Console',
    navSettings: 'Settings',
    navHelp: 'Help & Support',
    headerDashboardTitle: 'Civic Command & Transparency',
    headerLive: 'Hyderabad · Live',
    headerSearchPlaceholder: 'Jump to view (map, report, alerts, settings)…',
    reportIssueBtn: '+ Report Issue',
    backToDashboard: '← Dashboard',
    signOut: 'Sign out',
    settingsPrefs: 'Settings & Preferences',
    publicHome: 'Public Home Page',
    reportTitle: 'Report a Civic Issue',
    reportSubtitle: 'Speak or type your issue in తెలుగు, हिन्दी or English in one place.',
    useLocation: 'Use my location',
    allCases: 'All cases',
    speakBtn: '🎤 Speak',
    stopBtn: 'Stop',
    pauseBtn: 'Pause',
    resumeBtn: 'Resume',
    undoBtn: 'Undo',
    generateReport: 'Generate report',
    generating: 'Generating…',
    dictatePlaceholder: 'Tap Speak or type your civic issue in తెలుగు, हिन्दी or English…',
    notificationsTitle: 'Notifications',
    notificationsSubtitle: 'Real-time civic alerts, SLA escalations, and resident verification requests.',
    markAllRead: 'Mark all as read',
    settingsTitle: 'Settings',
    settingsSubtitle: 'Manage your profile, voice dictation defaults, alert preferences, and workspace data.',
    helpTitle: 'Help & Support',
    helpSubtitle: 'Quick guides, emergency contacts, and answers about NagarVaani.',
    whatsappTitle: 'WhatsApp Agent & Reminders',
    whatsappSubtitle: 'Automated WhatsApp updates when an issue is taken, in progress, escalated, or awaiting resolution.',
    myComplaintsTitle: 'My Complaints',
    myComplaintsSubtitle: 'Personal civic reports submitted from your account.',
    emailCardTitle: 'Your complaint to',
    emailConsentLabel: 'I have reviewed the email draft and consent to send it to the municipal office(s) above.',
    sendToOffice: 'Send to',
  },
  te: {
    brand: 'నగర్‌వాణి',
    navDashboard: 'డ్యాష్‌బోర్డ్',
    navReport: 'సమస్యను నివేదించండి',
    navMyReports: 'నా నివేదికలు',
    navMyComplaints: 'నా ఫిర్యాదులు',
    navMapView: 'మ్యాప్ వీక్షణ',
    navCommunityMap: 'కమ్యూనిటీ మ్యాప్',
    navAnalytics: 'విశ్లేషణలు',
    navNotifications: 'నోటిఫికేషన్లు',
    navWhatsApp: 'వాట్సాప్ ఏజెంట్',
    navOfficer: 'అధికారి పోర్టల్',
    navAdmin: 'అడ్మిన్ కన్సోల్',
    navSettings: 'సెట్టింగ్‌లు',
    navHelp: 'సహాయం & మద్దతు',
    headerDashboardTitle: 'పౌర కమాండ్ & పారదర్శకత',
    headerLive: 'హైదరాబాద్ · లైవ్',
    headerSearchPlaceholder: 'పేజీకి వెళ్ళండి (map, report, alerts, settings)…',
    reportIssueBtn: '+ సమస్య నివేదించండి',
    backToDashboard: '← డ్యాష్‌బోర్డ్',
    signOut: 'సైన్ అవుట్',
    settingsPrefs: 'సెట్టింగ్‌లు & ప్రాధాన్యతలు',
    publicHome: 'పబ్లిక్ హోమ్ పేజీ',
    reportTitle: 'పౌర సమస్యను నివేదించండి',
    reportSubtitle: 'తెలుగు, हिन्दी లేదా English లో ఒకే బాక్స్‌లో మాట్లాడండి లేదా టైప్ చేయండి.',
    useLocation: 'నా లొకేషన్ వాడండి',
    allCases: 'అన్ని కేసులు',
    speakBtn: '🎤 మాట్లాడండి',
    stopBtn: 'ఆపండి',
    pauseBtn: 'విరామం',
    resumeBtn: 'కొనసాగించు',
    undoBtn: 'వెనక్కి',
    generateReport: 'రిపోర్ట్ రూపొందించు',
    generating: 'రూపొందిస్తోంది…',
    dictatePlaceholder: 'మాట్లాడండి నొక్కండి లేదా తెలుగు, हिन्दी, English లో సమస్యను టైప్ చేయండి…',
    notificationsTitle: 'నోటిఫికేషన్లు',
    notificationsSubtitle: 'తక్షణ పౌర హెచ్చరికలు, SLA ఎస్కలేషన్లు మరియు నిర్ధారణ అభ్యర్థనలు.',
    markAllRead: 'అన్నీ చదివినట్లు గుర్తించు',
    settingsTitle: 'సెట్టింగ్‌లు',
    settingsSubtitle: 'మీ ప్రొఫైల్, వాయిస్ డిక్టేషన్, నోటిఫికేషన్లు మరియు డేటాను నిర్వహించండి.',
    helpTitle: 'సహాయం & మద్దతు',
    helpSubtitle: 'త్వరిత మార్గదర్శకాలు, అత్యవసర నంబర్లు మరియు సమాధానాలు.',
    whatsappTitle: 'వాట్సాప్ ఏజెంట్ & రిమైండర్లు',
    whatsappSubtitle: 'సమస్య స్వీకరణ, పురోగతి మరియు పరిష్కార నిర్ధారణ కోసం ఆటోమేటిక్ వాట్సాప్ సందేశాలు.',
    myComplaintsTitle: 'నా ఫిర్యాదులు',
    myComplaintsSubtitle: 'మీ ఖాతా నుండి పంపిన వ్యక్తిగత పౌర ఫిర్యాదులు.',
    emailCardTitle: 'మీ ఫిర్యాదు పంపే కార్యాలయం',
    emailConsentLabel: 'నేను ఈ ఇమెయిల్ డ్రాఫ్ట్‌ను సమీక్షించాను మరియు పై మున్సిపల్ కార్యాలయానికి పంపడానికి అంగీకరిస్తున్నాను.',
    sendToOffice: 'కార్యాలయానికి పంపండి',
  },
  hi: {
    brand: 'नगरवाणी',
    navDashboard: 'डैशबोर्ड',
    navReport: 'समस्या दर्ज करें',
    navMyReports: 'मेरी रिपोर्ट्स',
    navMyComplaints: 'मेरी शिकायतें',
    navMapView: 'मैप दृश्य',
    navCommunityMap: 'कम्युनिटी मैप',
    navAnalytics: 'विश्लेषण',
    navNotifications: 'सूचनाएं',
    navWhatsApp: 'व्हाट्सएप एजेंट',
    navOfficer: 'अधिकारी पोर्टल',
    navAdmin: 'एडमिन कंसोल',
    navSettings: 'सेटिंग्स',
    navHelp: 'सहायता और समर्थन',
    headerDashboardTitle: 'नागरिक कमांड और पारदर्शिता',
    headerLive: 'हैदराबाद · लाइव',
    headerSearchPlaceholder: 'व्यू पर जाएं (map, report, alerts, settings)…',
    reportIssueBtn: '+ समस्या दर्ज करें',
    backToDashboard: '← डैशबोर्ड',
    signOut: 'साइन आउट',
    settingsPrefs: 'सेटिंग्स और प्राथमिकताएं',
    publicHome: 'पब्लिक होम पेज',
    reportTitle: 'नागरिक समस्या दर्ज करें',
    reportSubtitle: 'తెలుగు, हिन्दी या English में एक ही बॉक्स में बोलें या लिखें।',
    useLocation: 'मेरी लोकेशन लें',
    allCases: 'सभी मामले',
    speakBtn: '🎤 बोलें',
    stopBtn: 'रोकें',
    pauseBtn: 'विराम',
    resumeBtn: 'जारी रखें',
    undoBtn: 'पूर्ववत करें',
    generateReport: 'रिपोर्ट बनाएं',
    generating: 'बन रही है…',
    dictatePlaceholder: 'बोलें दबाएं या తెలుగు, हिन्दी, English में अपनी समस्या लिखें…',
    notificationsTitle: 'सूचनाएं',
    notificationsSubtitle: 'ताज़ा नागरिक अलर्ट, SLA एस्केलेशन और समाधान सत्यापन अनुरोध।',
    markAllRead: 'सभी को पढ़ा हुआ मानें',
    settingsTitle: 'सेटिंग्स',
    settingsSubtitle: 'अपनी प्रोफ़ाइल, वॉइस डिक्टेशन, अलर्ट और वर्कस्पेस डेटा प्रबंधित करें।',
    helpTitle: 'सहायता और समर्थन',
    helpSubtitle: 'त्वरित गाइड, आपातकालीन संपर्क और नागरवाणी के बारे में जानकारी।',
    whatsappTitle: 'व्हाट्सएप एजेंट और रिमाइंडर',
    whatsappSubtitle: 'शिकायत दर्ज होने, प्रक्रिया और समाधान की पुष्टि के लिए स्वचालित व्हाट्सएप अपडेट।',
    myComplaintsTitle: 'मेरी शिकायतें',
    myComplaintsSubtitle: 'आपके खाते से दर्ज की गई व्यक्तिगत नागरिक शिकायतें।',
    emailCardTitle: 'आपकी शिकायत प्राप्तकर्ता',
    emailConsentLabel: 'मैंने ईमेल ड्राफ्ट की समीक्षा कर ली है और इसे ऊपर दिए गए नगर निगम कार्यालय को भेजने की सहमति देता/देती हूँ।',
    sendToOffice: 'कार्यालय को भेजें',
  },
}

const LanguageContext = createContext({
  lang: 'en',
  setLang: () => {},
  t: (k) => TRANSLATIONS.en[k] || k,
})

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(() => {
    try {
      const saved = localStorage.getItem('nv_lang')
      if (saved === 'te' || saved === 'hi' || saved === 'en') return saved
    } catch {
      // ignore
    }
    return 'en'
  })

  const setLang = (next) => {
    const val = next === 'te' || next === 'hi' ? next : 'en'
    setLangState(val)
    try {
      localStorage.setItem('nv_lang', val)
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  const t = (key) => TRANSLATIONS[lang]?.[key] || TRANSLATIONS.en[key] || key

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>
      {children}
    </LanguageContext.Provider>
  )
}

export function useLanguage() {
  return useContext(LanguageContext)
}
