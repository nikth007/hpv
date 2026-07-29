'use client';

import InfoPage from '@/components/InfoPage';
import { BRAND } from '@/lib/brand';

export default function AboutPage() {
  return (
    <InfoPage titleEn="About the programme" titleTa="திட்டம் பற்றி">
      {(t) => (
        <>
          <p className="pub-lede">
            {t(`${BRAND.name} is the digital record system for the HPV DNA cervical cancer screening programme operating on a hub-and-spoke model across Tamil Nadu.`,
               `${BRAND.name} என்பது தமிழ்நாட்டில் மைய-கிளை முறையில் இயங்கும் HPV DNA கருப்பைவாய் புற்றுநோய் பரிசோதனைத் திட்டத்தின் டிஜிட்டல் பதிவு அமைப்பு.`)}
          </p>

          <h2>{t('Why cervical cancer screening', 'ஏன் இந்தப் பரிசோதனை')}</h2>
          <p>
            {t('Cervical cancer is among the most common cancers affecting women in India, and it is one of the most preventable. Testing for high-risk HPV finds the infection that can lead to cancer years before disease develops, which is why the test result must reliably reach the woman it belongs to.',
               'இந்தியப் பெண்களைப் பாதிக்கும் மிகவும் பொதுவான புற்றுநோய்களில் ஒன்று கருப்பைவாய் புற்றுநோய் — தடுக்கக்கூடியதும் கூட. அதிக ஆபத்துள்ள HPV பரிசோதனை, நோய் உருவாகும் முன்பே தொற்றைக் கண்டறிகிறது.')}
          </p>

          <h2>{t('The hub-and-spoke model', 'மைய-கிளை முறை')}</h2>
          <p>
            {t(`Spoke centres -- government hospitals and primary health centres -- register women and collect samples. Samples travel in batches to the hub laboratory at ${BRAND.hub}, which runs the HPV DNA test and reports the result. Positive results generate a referral that is tracked until it is closed.`,
               `கிளை மையங்கள் — அரசு மருத்துவமனைகள் மற்றும் ஆரம்ப சுகாதார நிலையங்கள் — பெண்களைப் பதிவு செய்து மாதிரிகளைச் சேகரிக்கின்றன. மாதிரிகள் தொகுப்பாக ${BRAND.hub} ஆய்வகத்திற்குச் செல்கின்றன.`)}
          </p>

          <h2>{t('What the system records', 'அமைப்பு பதிவு செய்வது')}</h2>
          <ul>
            <li>{t('Registration with an Aadhaar or ABHA identifier, stored securely and never in full.', 'ஆதார் அல்லது ABHA அடையாளத்துடன் பதிவு — முழுமையாக சேமிக்கப்படுவதில்லை.')}</li>
            <li>{t('A unique barcode for every sample, generated so that two samples can never share one.', 'ஒவ்வொரு மாதிரிக்கும் தனித்துவமான பார்கோடு.')}</li>
            <li>{t('A digital dispatch manifest for every consignment, and a scanned receipt at the hub.', 'ஒவ்வொரு அனுப்புதலுக்கும் டிஜிட்டல் பட்டியல், மையத்தில் ஸ்கேன் செய்யப்பட்ட ரசீது.')}</li>
            <li>{t('The laboratory result, the referral it triggers, and the follow-up through to closure.', 'ஆய்வக முடிவு, பரிந்துரை, மற்றும் முடியும் வரையிலான தொடர்நடவடிக்கை.')}</li>
            <li>{t('An unchangeable record of every status change, with the time and the person responsible.', 'ஒவ்வொரு நிலை மாற்றத்தின் மாற்ற முடியாத பதிவு — நேரம் மற்றும் பொறுப்பானவர் உட்பட.')}</li>
          </ul>

          <h2>{t('Who runs it', 'யார் நடத்துகிறார்கள்')}</h2>
          <p>
            {t(`The programme is run by the ${BRAND.department}, ${BRAND.government}, under the ${BRAND.mission}, with the hub laboratory at ${BRAND.hub}.`,
               `${BRAND.departmentTa}, ${BRAND.governmentTa} — ${BRAND.mission} கீழ் இயங்குகிறது.`)}
          </p>

          <h2>{t('Contact', 'தொடர்பு')}</h2>
          <p>{t('Helpline', 'உதவி எண்')}: <a href={`tel:${BRAND.helpline.replace(/\D/g, '')}`}>{BRAND.helpline}</a> · {BRAND.helplineHours}<br />{BRAND.supportEmail}</p>
        </>
      )}
    </InfoPage>
  );
}
