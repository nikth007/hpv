// Product identity in one place.
//
// Working name: HPV Sethu. "Sethu" (சேது / सेतु) means bridge, which is
// literally what the product is -- the bridge carrying a woman's sample from a
// spoke clinic to the IOG hub laboratory and her result back again. It reads
// naturally in Tamil and Hindi, and keeps HPV as the prefix.
//
// Change it here and it changes everywhere.

export const BRAND = {
  name: 'HPV Sethu',
  shortName: 'HPV Sethu',
  initials: 'HS',
  tagline: 'Cervical cancer screening, tracked from the clinic to the lab and back',
  taglineTa: 'கருப்பைவாய் புற்றுநோய் பரிசோதனை — மருத்துவமனையிலிருந்து ஆய்வகம் வரை',
  programme: 'HPV DNA Cervical Cancer Screening Programme',
  programmeTa: 'HPV DNA கருப்பைவாய் புற்றுநோய் பரிசோதனைத் திட்டம்',
  hub: 'Institute of Obstetrics & Gynaecology, Egmore',
  department: 'Health and Family Welfare Department',
  departmentTa: 'சுகாதாரம் மற்றும் குடும்ப நல துறை',
  government: 'Government of Tamil Nadu',
  governmentTa: 'தமிழ்நாடு அரசு',
  mission: 'National Health Mission',
  helpline: '1800-XXX-XXXX',
  helplineHours: 'Monday to Saturday, 9am to 6pm IST',
  supportEmail: 'support[at]hpvsethu[dot]tn[dot]gov[dot]in'
} as const;

// Public pages render outside the authenticated shell.
export const PUBLIC_PATHS = ['/', '/about', '/privacy', '/terms', '/login'];

export function isPublicPath(pathname: string | null) {
  return Boolean(pathname && PUBLIC_PATHS.includes(pathname));
}
