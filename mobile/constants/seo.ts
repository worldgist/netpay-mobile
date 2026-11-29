/** Public brand origin. SEO stays on this host even if a local build points elsewhere. */
const SEO_ORIGIN = 'https://www.netppay.com';

function seoUrl(path = ''): string {
  if (!path || path === '/') return `${SEO_ORIGIN}/`;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${SEO_ORIGIN}${normalized}`;
}

export const SEO_SITE_NAME = 'NetPay';
export const SEO_LEGAL_NAME = 'Netpay World Enterprise Ltd';
export const SEO_DEFAULT_TITLE = 'Netpay | Buy Airtime, Data & Pay Bills Online in Nigeria';
export const SEO_DEFAULT_DESCRIPTION =
  'Netpay makes it easy to buy airtime, mobile data, pay electricity bills, renew cable TV subscriptions, and access convenient digital payment services in Nigeria.';
export const SEO_DEFAULT_KEYWORDS = [
  'Netpay',
  'Netpay Nigeria',
  'Netpay app',
  'Netpay bill payment',
  'Netpay airtime',
  'Netpay data',
  'Netpay World Enterprise Ltd',
  'buy airtime Nigeria',
  'buy data Nigeria',
  'electricity payment Nigeria',
  'cable TV subscription Nigeria',
  'digital payments Nigeria',
].join(', ');

export const SEO_OG_IMAGE = seoUrl('/og-image.png');
export const SEO_LOGO = seoUrl('/logo.png');
export const SEO_OG_IMAGE_ALT =
  'Netpay — buy airtime, data and pay bills online in Nigeria';
export const SEO_TWITTER_HANDLE = '@netpay';

/** Google Search Console HTML-tag verification token (optional). */
export const GOOGLE_SITE_VERIFICATION = (
  process.env.EXPO_PUBLIC_GOOGLE_SITE_VERIFICATION || ''
).trim();

export type SeoPageKey =
  | 'home'
  | 'features'
  | 'services'
  | 'about'
  | 'contact'
  | 'faq'
  | 'privacy'
  | 'terms'
  | 'support'
  | 'download'
  | 'airtime'
  | 'data'
  | 'electricity'
  | 'cable'
  | 'education'
  | 'betting'
  | 'wallet'
  | 'transfer'
  | 'login'
  | 'signup';

export type SeoDefinition = {
  title: string;
  description: string;
  path: string;
  keywords?: string;
  noIndex?: boolean;
};

export const SEO_PAGES: Record<SeoPageKey, SeoDefinition> = {
  home: {
    title: SEO_DEFAULT_TITLE,
    description: SEO_DEFAULT_DESCRIPTION,
    path: '/',
    keywords: SEO_DEFAULT_KEYWORDS,
  },
  features: {
    title: 'Netpay Features | Secure Wallet and Bill Payments',
    description:
      'See how Netpay handles instant bill payments, wallet funding, receipts, PIN unlock and transaction history for customers in Nigeria.',
    path: '/features',
    keywords: 'Netpay features, Netpay wallet, Netpay app, bill payment receipts',
  },
  services: {
    title: 'Netpay Services | Airtime, Data, Electricity and Cable TV',
    description:
      'Netpay services include airtime recharge, mobile data, electricity payments, cable TV, education payments, wallet funding and transfers.',
    path: '/services',
    keywords: 'Netpay services, Netpay bill payment, Netpay airtime, Netpay data',
  },
  about: {
    title: 'About Netpay | Netpay World Enterprise Ltd',
    description:
      'Netpay is the digital payments brand of Netpay World Enterprise Ltd, built for airtime, data, electricity, cable TV and everyday payments in Nigeria.',
    path: '/about',
    keywords: 'About Netpay, Netpay Nigeria, Netpay World Enterprise Ltd, Netpay bill payment',
  },
  contact: {
    title: 'Contact Netpay | Customer Support in Nigeria',
    description:
      'Contact Netpay for help with airtime, data, electricity, cable TV, wallet funding and transfers. Support is available by email, phone and WhatsApp.',
    path: '/contact',
    keywords: 'Contact Netpay, Netpay support, Netpay customer care',
  },
  faq: {
    title: 'Netpay FAQ | Help with Bills, Wallet and Transfers',
    description:
      'Read answers about the Netpay wallet, airtime and data purchases, electricity and cable TV payments, transfers and account security.',
    path: '/faq',
    keywords: 'Netpay FAQ, Netpay help, Netpay bill payment questions',
  },
  privacy: {
    title: 'Privacy Policy | Netpay',
    description:
      'Read how Netpay collects, uses and protects personal information for wallet funding, bill payments and transfers in Nigeria.',
    path: '/privacy-policy',
    keywords: 'Netpay privacy policy, Netpay data protection',
  },
  terms: {
    title: 'Terms and Conditions | Netpay',
    description:
      'Read the terms for using Netpay to buy airtime and data, pay electricity and cable TV, fund a wallet and send transfers.',
    path: '/terms-and-conditions',
    keywords: 'Netpay terms and conditions, Netpay terms of service',
  },
  support: {
    title: 'Netpay Help and Support',
    description:
      'Get Netpay help with a payment, wallet funding, a transfer or your account, and find the customer support contact options.',
    path: '/support',
    keywords: 'Netpay support, Netpay help, Netpay customer service',
  },
  download: {
    title: 'Download Netpay | Use the Netpay App',
    description:
      'Open Netpay in your browser or add it to your home screen. Use the same account for airtime, data, bills, wallet funding and transfers.',
    path: '/download',
    keywords: 'Netpay app, download Netpay, Netpay Nigeria app',
  },
  airtime: {
    title: 'Netpay Airtime Recharge | MTN, Airtel, Glo and 9mobile',
    description:
      'Recharge MTN, Airtel, Glo and 9mobile airtime on Netpay. Pay from your wallet and send airtime to any Nigerian number.',
    path: '/airtime',
    keywords: 'Netpay airtime, buy airtime Nigeria, MTN airtime, Airtel airtime',
  },
  data: {
    title: 'Netpay Data | Buy Mobile Data in Nigeria',
    description:
      'Buy daily, weekly and monthly mobile data on Netpay for MTN, Airtel, Glo and 9mobile, paid from your Netpay wallet.',
    path: '/data',
    keywords: 'Netpay data, buy data Nigeria, MTN data, Airtel data',
  },
  electricity: {
    title: 'Netpay Electricity Payments | Prepaid Tokens in Nigeria',
    description:
      'Pay electricity on Netpay and buy prepaid tokens for major Nigerian discos. Meter details are confirmed before you pay.',
    path: '/buy/electricity',
    keywords: 'Netpay electricity, buy electricity token Nigeria, prepaid meter',
  },
  cable: {
    title: 'Netpay Cable TV | DStv, GOtv and StarTimes',
    description:
      'Renew DStv, GOtv and StarTimes on Netpay. Enter your smartcard, choose a package and pay from your wallet.',
    path: '/buy/cable-tv',
    keywords: 'Netpay cable TV, pay DStv, GOtv subscription, StarTimes',
  },
  education: {
    title: 'Netpay Education Payments | WAEC, NECO and JAMB',
    description:
      'Buy WAEC, NECO and JAMB PINs and result checkers on Netpay and copy the PIN from your receipt.',
    path: '/buy/education',
    keywords: 'Netpay education, WAEC PIN, NECO PIN, JAMB PIN',
  },
  betting: {
    title: 'Netpay Betting Wallet Funding',
    description:
      'Fund supported betting wallets from your Netpay account. Choose the company, enter the user ID and confirm the payment.',
    path: '/buy/betting',
    keywords: 'Netpay betting, fund betting wallet Nigeria',
  },
  wallet: {
    title: 'Fund a Netpay Wallet',
    description:
      'Fund your Netpay wallet with a dedicated virtual account, then use the balance for airtime, data, bills and transfers.',
    path: '/wallet',
    keywords: 'Netpay wallet, fund Netpay wallet, Netpay virtual account',
  },
  transfer: {
    title: 'Netpay Transfers | Send Money to Another Netpay User',
    description:
      'Send money from your Netpay wallet to another Netpay user so they can pay bills from the same platform.',
    path: '/buy/transfer',
    keywords: 'Netpay transfer, send money Netpay, Netpay wallet transfer',
  },
  login: {
    title: 'Login to Netpay',
    description: 'Sign in to Netpay to buy airtime and data, pay bills, fund your wallet and view your transactions.',
    path: '/auth/login',
    keywords: 'Netpay login, Netpay sign in, Netpay account',
  },
  signup: {
    title: 'Create a Netpay Account',
    description: 'Create a Netpay account to buy airtime and data, pay electricity and cable TV, and fund a wallet in Nigeria.',
    path: '/auth/signup',
    keywords: 'Netpay signup, create Netpay account',
  },
};

export function resolveSeo(
  key: SeoPageKey,
  overrides?: Partial<Pick<SeoDefinition, 'title' | 'description' | 'keywords' | 'path'>>,
): SeoDefinition & { canonical: string; url: string } {
  const page = SEO_PAGES[key];
  const path = overrides?.path || page.path;
  return {
    ...page,
    title: overrides?.title || page.title,
    description: overrides?.description || page.description,
    keywords: overrides?.keywords || page.keywords || SEO_DEFAULT_KEYWORDS,
    path,
    canonical: seoUrl(path),
    url: seoUrl(path),
  };
}

export function organizationJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${SEO_ORIGIN}/#organization`,
    name: 'Netpay',
    legalName: SEO_LEGAL_NAME,
    alternateName: ['NetPay', 'Netpay Nigeria', 'Netppay'],
    url: SEO_ORIGIN,
    logo: {
      '@type': 'ImageObject',
      url: SEO_LOGO,
      width: 1080,
      height: 945,
    },
    image: SEO_OG_IMAGE,
    email: 'support@netppay.com',
    telephone: '+2347067398399',
    description: SEO_DEFAULT_DESCRIPTION,
    areaServed: {
      '@type': 'Country',
      name: 'Nigeria',
    },
    knowsAbout: [
      'Airtime recharge',
      'Mobile data',
      'Electricity payments',
      'Cable TV subscriptions',
      'Education payments',
      'Digital wallet',
      'Money transfer',
    ],
    contactPoint: [
      {
        '@type': 'ContactPoint',
        contactType: 'customer support',
        email: 'support@netppay.com',
        telephone: '+2347067398399',
        availableLanguage: ['English'],
        areaServed: 'NG',
      },
    ],
  };
}

export function websiteJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${SEO_ORIGIN}/#website`,
    name: 'Netpay',
    alternateName: ['NetPay', 'Netpay Nigeria', 'Netppay'],
    url: `${SEO_ORIGIN}/`,
    description: SEO_DEFAULT_DESCRIPTION,
    inLanguage: 'en-NG',
    publisher: {
      '@id': `${SEO_ORIGIN}/#organization`,
    },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${SEO_ORIGIN}/search?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

/** Helps Google understand NetPay as a bill-payment / fintech product. */
export function softwareApplicationJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Netpay',
    applicationCategory: 'FinanceApplication',
    applicationSubCategory: 'Bill Payment',
    operatingSystem: 'Web, Android, iOS',
    url: `${SEO_ORIGIN}/`,
    description: SEO_DEFAULT_DESCRIPTION,
    image: SEO_OG_IMAGE,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'NGN',
    },
    featureList: [
      'Airtime top-up',
      'Data bundles',
      'Electricity tokens',
      'Cable TV payments',
      'Education PINs',
      'Wallet funding',
      'Transfers',
      'PIN and biometric unlock',
    ],
    publisher: {
      '@id': `${SEO_ORIGIN}/#organization`,
    },
  };
}

/** Landing-page service catalog for rich results context. */
export function landingServicesJsonLd() {
  const services = [
    {
      name: 'Airtime Top-up',
      description: 'Buy MTN, Airtel, Glo and 9mobile airtime instantly from your NetPay wallet.',
      url: seoUrl('/airtime'),
    },
    {
      name: 'Data Bundles',
      description: 'Buy daily, weekly and monthly data plans for major Nigerian networks.',
      url: seoUrl('/data'),
    },
    {
      name: 'Electricity Tokens',
      description: 'Buy prepaid electricity tokens and settle bills across major discos.',
      url: seoUrl('/buy/electricity'),
    },
    {
      name: 'Cable TV',
      description: 'Renew DStv, GOtv and StarTimes subscriptions online.',
      url: seoUrl('/buy/cable-tv'),
    },
    {
      name: 'Education PINs',
      description: 'Buy WAEC, NECO and JAMB pins and result checkers.',
      url: seoUrl('/buy/education'),
    },
    {
      name: 'Wallet Funding',
      description: 'Fund your NetPay wallet with a dedicated virtual account.',
      url: seoUrl('/wallet'),
    },
  ];

  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'NetPay bill payment services',
    itemListElement: services.map((service, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      item: {
        '@type': 'Service',
        name: service.name,
        description: service.description,
        url: service.url,
        provider: {
          '@id': `${SEO_ORIGIN}/#organization`,
        },
        areaServed: {
          '@type': 'Country',
          name: 'Nigeria',
        },
      },
    })),
  };
}

export function breadcrumbJsonLd(items: { name: string; path: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: seoUrl(item.path),
    })),
  };
}

function webPageJsonLd(page: SeoPageKey, pathOverride?: string) {
  const seo = { ...SEO_PAGES[page], path: pathOverride || SEO_PAGES[page].path };
  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': `${seoUrl(seo.path)}#webpage`,
    url: seoUrl(seo.path),
    name: seo.title,
    description: seo.description,
    isPartOf: { '@id': `${SEO_ORIGIN}/#website` },
    about: { '@id': `${SEO_ORIGIN}/#organization` },
    inLanguage: 'en-NG',
    primaryImageOfPage: SEO_OG_IMAGE,
  };
}

const BREADCRUMB_NAMES: Partial<Record<SeoPageKey, string>> = {
  features: 'Features',
  services: 'Services',
  about: 'About Netpay',
  contact: 'Contact',
  faq: 'FAQ',
  privacy: 'Privacy Policy',
  terms: 'Terms and Conditions',
  support: 'Help and Support',
  download: 'Download',
  airtime: 'Airtime',
  data: 'Data',
  electricity: 'Electricity',
  cable: 'Cable TV',
  education: 'Education',
  betting: 'Betting',
  wallet: 'Wallet',
  transfer: 'Transfers',
  login: 'Login',
  signup: 'Create account',
};

export function jsonLdForPage(page: SeoPageKey, pathOverride?: string): Record<string, unknown>[] {
  const brand = [organizationJsonLd(), websiteJsonLd()];
  if (page === 'home') {
    return [...brand, softwareApplicationJsonLd(), webPageJsonLd(page), landingServicesJsonLd()];
  }

  const seo = { ...SEO_PAGES[page], path: pathOverride || SEO_PAGES[page].path };
  const crumbs = breadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: BREADCRUMB_NAMES[page] || seo.title, path: seo.path },
  ]);
  const extra = page === 'services' || page === 'download' ? [landingServicesJsonLd()] : [];
  if (page === 'download') extra.unshift(softwareApplicationJsonLd());
  return [...brand, webPageJsonLd(page, pathOverride), crumbs, ...extra];
}
