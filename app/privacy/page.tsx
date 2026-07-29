'use client';

import InfoPage from '@/components/InfoPage';
import { BRAND } from '@/lib/brand';

export default function PrivacyPage() {
  return (
    <InfoPage titleEn="Privacy" titleTa="தனியுரிமை">
      {(t) => (
        <>
          <p className="pub-lede">
            {t('This page explains what the system stores about a woman who is screened, and what it deliberately does not store.',
               'பரிசோதிக்கப்படும் பெண்ணைப் பற்றி என்ன சேமிக்கப்படுகிறது, என்ன சேமிக்கப்படுவதில்லை என்பதை இந்தப் பக்கம் விளக்குகிறது.')}
          </p>

          <h2>{t('Aadhaar and ABHA', 'ஆதார் மற்றும் ABHA')}</h2>
          <p>
            {t('A full Aadhaar number is never written to the database. The number is converted into a secured one-way value used only to recognise a repeat visit, and the last four digits are kept so staff can confirm they have the right person. ABHA numbers are handled the same way and shown masked.',
               'முழு ஆதார் எண் தரவுத்தளத்தில் எழுதப்படுவதில்லை. மீண்டும் வருகையை அடையாளம் காண மட்டுமே பாதுகாக்கப்பட்ட மதிப்பு பயன்படுகிறது; கடைசி நான்கு இலக்கங்கள் மட்டும் சேமிக்கப்படுகின்றன.')}
          </p>

          <h2>{t('What is stored', 'சேமிக்கப்படுவது')}</h2>
          <ul>
            <li>{t('Name, age, mobile number and the centre where you were screened.', 'பெயர், வயது, கைபேசி எண் மற்றும் பரிசோதனை செய்யப்பட்ட மையம்.')}</li>
            <li>{t('The sample barcode, its journey, and the laboratory result.', 'மாதிரி பார்கோடு, அதன் பயணம், ஆய்வக முடிவு.')}</li>
            <li>{t('Any referral made and its follow-up status.', 'பரிந்துரை மற்றும் அதன் தொடர்நிலை.')}</li>
          </ul>

          <h2>{t('Who can see it', 'யார் பார்க்க முடியும்')}</h2>
          <p>
            {t('Staff at a spoke centre see only the records of their own centre. Hub, laboratory and programme staff see what their role requires. Every access and every change is recorded against the person who made it.',
               'கிளை மைய ஊழியர்கள் தங்கள் மையப் பதிவுகளை மட்டுமே பார்க்க முடியும். ஒவ்வொரு அணுகலும் மாற்றமும் பதிவாகும்.')}
          </p>

          <h2>{t('Published figures', 'வெளியிடப்படும் புள்ளிவிவரங்கள்')}</h2>
          <p>
            {t('The figures on the home page are totals across the whole programme. No individual record, and no centre-level clinical result, is published publicly.',
               'முகப்புப் பக்கத்தில் உள்ள எண்கள் மொத்தத் தொகைகள் மட்டுமே. தனிநபர் பதிவு எதுவும் வெளியிடப்படுவதில்லை.')}
          </p>

          <h2>{t('Questions', 'கேள்விகள்')}</h2>
          <p>{BRAND.supportEmail} · <a href={`tel:${BRAND.helpline.replace(/\D/g, '')}`}>{BRAND.helpline}</a></p>

          <p className="pub-muted">
            {t('This notice describes the system as built. Final wording for consent, data retention and grievance redressal is subject to approval under the Digital Personal Data Protection Act and local hospital policy before live patient use.',
               'இது கட்டப்பட்டுள்ள அமைப்பை விவரிக்கிறது. இறுதி வாசகம் DPDP சட்டத்தின் கீழ் ஒப்புதலுக்கு உட்பட்டது.')}
          </p>
        </>
      )}
    </InfoPage>
  );
}
