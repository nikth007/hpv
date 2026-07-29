'use client';

import InfoPage from '@/components/InfoPage';
import { BRAND } from '@/lib/brand';

export default function TermsPage() {
  return (
    <InfoPage titleEn="Terms of use" titleTa="பயன்பாட்டு விதிகள்">
      {(t) => (
        <>
          <p className="pub-lede">
            {t(`${BRAND.name} is an official system of the ${BRAND.department}, ${BRAND.government}. Access is granted to named health staff for programme work only.`,
               `${BRAND.name} என்பது ${BRAND.governmentTa} அதிகாரப்பூர்வ அமைப்பு. திட்டப் பணிக்காக மட்டுமே அணுகல் வழங்கப்படுகிறது.`)}
          </p>

          <h2>{t('Acceptable use', 'ஏற்கத்தக்க பயன்பாடு')}</h2>
          <ul>
            <li>{t('Use your own account. Do not share credentials or let another person work under your login.', 'உங்கள் சொந்தக் கணக்கைப் பயன்படுத்தவும். கடவுச்சொல்லைப் பகிர வேண்டாம்.')}</li>
            <li>{t('Access a record only when the programme requires it.', 'திட்டத்திற்குத் தேவைப்படும்போது மட்டுமே பதிவை அணுகவும்.')}</li>
            <li>{t('Do not copy, photograph or forward patient information outside the programme.', 'நோயாளர் தகவலை வெளியே நகலெடுக்கவோ அனுப்பவோ கூடாது.')}</li>
            <li>{t('Report a suspected account compromise to the helpline immediately.', 'கணக்கு சமரசம் செய்யப்பட்டதாக சந்தேகித்தால் உடனே தெரிவிக்கவும்.')}</li>
          </ul>

          <h2>{t('Accountability', 'பொறுப்புணர்வு')}</h2>
          <p>
            {t('Every status change is written to a record that cannot be edited or deleted, together with the time and the account responsible. Unauthorised access to health records may attract action under service rules and applicable law.',
               'ஒவ்வொரு நிலை மாற்றமும் திருத்த முடியாத பதிவில் எழுதப்படுகிறது. அனுமதியற்ற அணுகல் சட்டப்படி நடவடிக்கைக்கு உட்படும்.')}
          </p>

          <h2>{t('Availability', 'கிடைக்கும் தன்மை')}</h2>
          <p>
            {t('The system is provided for programme operations and may be unavailable during maintenance. Clinical decisions remain the responsibility of the treating clinician.',
               'பராமரிப்பின்போது சேவை கிடைக்காமல் போகலாம். மருத்துவ முடிவுகள் சிகிச்சை அளிக்கும் மருத்துவரின் பொறுப்பாகும்.')}
          </p>

          <h2>{t('Contact', 'தொடர்பு')}</h2>
          <p><a href={`tel:${BRAND.helpline.replace(/\D/g, '')}`}>{BRAND.helpline}</a> · {BRAND.supportEmail}</p>
        </>
      )}
    </InfoPage>
  );
}
