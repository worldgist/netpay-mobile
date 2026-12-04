INSERT INTO public.app_settings (setting_key, setting_value, setting_category, description)
VALUES (
  'landing_footer_content',
  '{
    "brandBlurb": "Nigeria’s best bill payments platform—powering airtime, data, entertainment, utilities, gaming, education and financial services with instant settlement, enterprise-grade security and a delightful orange-and-milk experience.",
    "companyTitle": "Company",
    "serviceTitle": "Services",
    "legalTitle": "Legal",
    "connectTitle": "Connect",
    "companyLinks": [
      {"label": "About Netpay", "href": "/about"},
      {"label": "Contact", "href": "/contact"},
      {"label": "Features", "href": "/features"},
      {"label": "FAQ", "href": "/faq"},
      {"label": "Help and Support", "href": "/support"},
      {"label": "Download", "href": "/download"}
    ],
    "serviceLinks": [
      {"label": "Airtime", "href": "/airtime"},
      {"label": "Data", "href": "/data"},
      {"label": "Electricity", "href": "/buy/electricity"},
      {"label": "Cable TV", "href": "/buy/cable-tv"},
      {"label": "Education", "href": "/buy/education"},
      {"label": "Wallet", "href": "/wallet"},
      {"label": "Transfers", "href": "/buy/transfer"}
    ],
    "legalLinks": [
      {"label": "Terms and Conditions", "href": "/terms-and-conditions"},
      {"label": "Privacy Policy", "href": "/privacy-policy"},
      {"label": "Contact", "href": "/contact"},
      {"label": "Help and Support", "href": "/support"}
    ],
    "socialLinks": [
      {"key": "x", "label": "Twitter / X", "url": "https://twitter.com/netpay"},
      {"key": "instagram", "label": "Instagram", "url": "https://instagram.com/netpay"},
      {"key": "facebook", "label": "Facebook", "url": "https://facebook.com/netpay"},
      {"key": "whatsapp", "label": "WhatsApp", "url": "https://wa.me/2347067398399"}
    ],
    "contactEmail": "support@netppay.com",
    "cacNote": "Registered with the Corporate Affairs Commission (CAC), RC: RN7062973.",
    "copyright": "Netpay World Enterprise Ltd. NetPay is the digital payments service for Nigeria.",
    "registration": "Corporate Affairs Commission Registration: RN7062973."
  }'::jsonb,
  'system',
  'Content, links, and social media shown in the Expo web landing page footer'
)
ON CONFLICT (setting_key) DO NOTHING;

DROP POLICY IF EXISTS "Public can view Expo landing footer content" ON public.app_settings;
CREATE POLICY "Public can view Expo landing footer content"
ON public.app_settings
FOR SELECT
USING (setting_key = 'landing_footer_content');
