/**
 * Writes crawlable HTML, robots.txt, sitemap.xml and vercel.json after expo export.
 * Uses EXPO_PUBLIC_SITE_URL so production URLs match the live domain.
 */
const fs = require('fs');
const path = require('path');

const siteUrl = 'https://www.netppay.com';
const distDir = path.join(__dirname, '..', 'dist');
const publicDir = path.join(__dirname, '..', 'public');
const mobileDir = path.join(__dirname, '..');
fs.mkdirSync(publicDir, { recursive: true });

if (!fs.existsSync(distDir)) {
  console.warn('[write-seo-files] dist/ missing — skip');
  process.exit(0);
}

const seoSource = fs.readFileSync(path.join(__dirname, '..', 'constants', 'seo.ts'), 'utf8');
const landingSource = fs.readFileSync(path.join(__dirname, '..', 'constants', 'landing.ts'), 'utf8');

function exportedString(source, name) {
  const match = source.match(new RegExp(`export const ${name} =\\s*'([^']*)'`));
  return match ? match[1].replace(/\\'/g, "'") : '';
}

function readSeoPages(source) {
  const homeTitle = exportedString(source, 'SEO_DEFAULT_TITLE');
  const homeDescription = exportedString(source, 'SEO_DEFAULT_DESCRIPTION');
  const body = source.split('export const SEO_PAGES')[1]?.split('export function resolveSeo')[0] || '';
  const pattern =
    /title:\s*(?:'([^']*)'|(SEO_DEFAULT_TITLE)),\s*description:\s*(?:'([^']*)'|(SEO_DEFAULT_DESCRIPTION)),\s*path:\s*'([^']+)'/g;
  return [...body.matchAll(pattern)].map((match) => ({
    title: match[1] || homeTitle,
    description: (match[3] || homeDescription).replace(/\s+/g, ' ').trim(),
    path: match[5],
  }));
}

function landingServices() {
  const block = landingSource.split('export const LANDING_SERVICES')[1]?.split('export const LANDING_PRODUCTS')[0] || '';
  return [...block.matchAll(/title: '([^']+)'[\s\S]*?description:\s*'([^']+)'[\s\S]*?slug: '([^']+)'/g)].map(
    (match) => ({
      title: match[1],
      description: match[2].replace(/\s+/g, ' ').trim(),
      slug: match[3],
    }),
  );
}

function landingFeatures() {
  const block = landingSource.split('export const LANDING_FEATURES')[1]?.split('export function findLandingFeature')[0] || '';
  return [...block.matchAll(/slug: '([^']+)'[\s\S]*?title: '([^']+)'[\s\S]*?detail:\s*\n?\s*'([^']+)'/g)].map(
    (match) => ({
      slug: match[1],
      title: `${match[2]} | Netpay`,
      h1: match[2],
      description: match[3].replace(/\s+/g, ' ').trim(),
      path: `/features/${match[1]}`,
    }),
  );
}

const SERVICE_PATHS = {
  airtime: '/airtime',
  data: '/data',
  electricity: '/buy/electricity',
  'cable-tv': '/buy/cable-tv',
  education: '/buy/education',
  betting: '/buy/betting',
  wallet: '/wallet',
  transfer: '/buy/transfer',
};

const pages = readSeoPages(seoSource).filter((page) => !page.path.startsWith('/auth'));
const features = landingFeatures();
const services = landingServices();
const heroValue = exportedString(landingSource, 'LANDING_HERO_VALUE');

const NAV = [
  ['Home', '/'],
  ['Services', '/services'],
  ['Airtime', '/airtime'],
  ['Data', '/data'],
  ['Electricity', '/buy/electricity'],
  ['Cable TV', '/buy/cable-tv'],
  ['Education', '/buy/education'],
  ['About', '/about'],
  ['FAQ', '/faq'],
  ['Help', '/support'],
  ['Download', '/download'],
  ['Contact', '/contact'],
];

function absolute(urlPath) {
  if (urlPath === '/') return `${siteUrl}/`;
  return `${siteUrl}${urlPath}`;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function replaceTag(html, pattern, tag) {
  if (pattern.test(html)) return html.replace(pattern, tag);
  return html.replace('</head>', `${tag}</head>`);
}

function priorityFor(urlPath) {
  if (urlPath === '/') return '1.0';
  if (['/airtime', '/data', '/buy/electricity', '/buy/cable-tv', '/buy/education', '/wallet', '/about', '/contact'].includes(urlPath)) {
    return '0.9';
  }
  if (urlPath.startsWith('/features/')) return '0.6';
  if (urlPath === '/privacy-policy' || urlPath === '/terms-and-conditions') return '0.4';
  return '0.7';
}

function jsonLd(page) {
  const pageUrl = absolute(page.path);
  const graph = [
    {
      '@type': 'Organization',
      '@id': `${siteUrl}/#organization`,
      name: 'Netpay',
      legalName: 'Netpay World Enterprise Ltd',
      alternateName: ['NetPay', 'Netpay Nigeria', 'Netppay'],
      url: siteUrl,
      logo: {
        '@type': 'ImageObject',
        url: `${siteUrl}/logo.png`,
        width: 1080,
        height: 945,
      },
      image: `${siteUrl}/og-image.png`,
      email: 'support@netppay.com',
      telephone: '+2347067398399',
      description: pages.find((entry) => entry.path === '/')?.description || page.description,
      areaServed: { '@type': 'Country', name: 'Nigeria' },
      contactPoint: {
        '@type': 'ContactPoint',
        contactType: 'customer support',
        email: 'support@netppay.com',
        telephone: '+2347067398399',
        availableLanguage: ['English'],
        areaServed: 'NG',
      },
    },
    {
      '@type': 'WebSite',
      '@id': `${siteUrl}/#website`,
      name: 'Netpay',
      alternateName: ['NetPay', 'Netpay Nigeria'],
      url: `${siteUrl}/`,
      description: pages.find((entry) => entry.path === '/')?.description || page.description,
      inLanguage: 'en-NG',
      publisher: { '@id': `${siteUrl}/#organization` },
      potentialAction: {
        '@type': 'SearchAction',
        target: { '@type': 'EntryPoint', urlTemplate: `${siteUrl}/search?q={search_term_string}` },
        'query-input': 'required name=search_term_string',
      },
    },
    {
      '@type': 'WebPage',
      '@id': `${pageUrl}#webpage`,
      url: pageUrl,
      name: page.title,
      description: page.description,
      isPartOf: { '@id': `${siteUrl}/#website` },
      about: { '@id': `${siteUrl}/#organization` },
      inLanguage: 'en-NG',
      primaryImageOfPage: `${siteUrl}/og-image.png`,
    },
  ];

  if (page.path === '/' || page.path === '/download') {
    graph.push({
      '@type': 'SoftwareApplication',
      name: 'Netpay',
      applicationCategory: 'FinanceApplication',
      applicationSubCategory: 'Bill Payment',
      operatingSystem: 'Web, Android, iOS',
      url: `${siteUrl}/`,
      description: pages.find((entry) => entry.path === '/')?.description,
      image: `${siteUrl}/og-image.png`,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'NGN' },
      publisher: { '@id': `${siteUrl}/#organization` },
    });
  }

  if (page.path !== '/') {
    const name = page.h1 || page.title.split('|')[0].trim();
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${siteUrl}/` },
        { '@type': 'ListItem', position: 2, name, item: pageUrl },
      ],
    });
  }

  if (page.path === '/' || page.path === '/services') {
    graph.push({
      '@type': 'ItemList',
      name: 'Netpay services',
      itemListElement: services.map((service, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        item: {
          '@type': 'Service',
          name: service.title,
          description: service.description,
          url: absolute(SERVICE_PATHS[service.slug] || `/buy/${service.slug}`),
          provider: { '@id': `${siteUrl}/#organization` },
          areaServed: { '@type': 'Country', name: 'Nigeria' },
        },
      })),
    });
  }

  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph });
}

const GTM_SNIPPET = `<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());</script><script async src="https://www.googletagmanager.com/gtm.js?id=GTM-WNP9T7ZJ"></script>`;

const INDEXABLE_STYLES = `<style id="netpay-indexable-styles">
  html:has(#netpay-indexable),
  body:has(#netpay-indexable) {
    height: auto;
    min-height: 100%;
    overflow: auto;
    background: #fff;
  }
  #root:has(#netpay-indexable) {
    display: block;
    height: auto;
    min-height: 100vh;
    background: #fff;
  }
  #netpay-indexable {
    box-sizing: border-box;
    width: min(100%, 1180px);
    min-height: 100vh;
    margin: 0 auto;
    padding: 24px clamp(16px, 5vw, 48px) 56px;
    color: #172b4d;
    background: #fff;
    font: 16px/1.65 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  }
  #netpay-indexable *,
  #netpay-indexable *::before,
  #netpay-indexable *::after {
    box-sizing: border-box;
  }
  #netpay-indexable::before {
    display: block;
    margin-bottom: 20px;
    color: #172b4d;
    content: "NETPAY";
    font-size: 20px;
    font-weight: 850;
    letter-spacing: 0.5px;
  }
  #netpay-indexable nav {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 0 0 42px;
    padding: 14px;
    border-radius: 16px;
    background: #ff7f00;
  }
  #netpay-indexable nav a {
    display: inline-flex;
    min-height: 40px;
    align-items: center;
    padding: 8px 12px;
    border-radius: 999px;
    color: #fff;
    font-size: 14px;
    font-weight: 650;
    text-decoration: none;
  }
  #netpay-indexable nav a:hover {
    background: rgba(255, 255, 255, 0.18);
  }
  #netpay-indexable h1 {
    max-width: 820px;
    margin: 0 0 20px;
    color: #172b4d;
    font-size: clamp(36px, 7vw, 64px);
    font-weight: 800;
    letter-spacing: -0.045em;
    line-height: 1.08;
  }
  #netpay-indexable > p {
    max-width: 760px;
    margin: 0 0 16px;
    color: #667085;
    font-size: clamp(16px, 2vw, 18px);
  }
  #netpay-indexable > section {
    margin-top: 18px;
    padding: 22px 24px;
    border: 1px solid #e8edf3;
    border-radius: 18px;
    background: #fff;
    box-shadow: 0 8px 24px rgba(23, 43, 77, 0.05);
  }
  #netpay-indexable h2 {
    margin: 0 0 8px;
    color: #172b4d;
    font-size: 20px;
    line-height: 1.35;
  }
  #netpay-indexable h2 a,
  #netpay-indexable section a {
    color: #d96800;
    text-decoration: none;
  }
  #netpay-indexable section p {
    margin: 0;
    color: #667085;
  }
  #netpay-indexable ul {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
    gap: 10px 24px;
    margin: 0;
    padding-left: 20px;
  }
  #netpay-indexable li {
    padding: 2px 0;
  }
  #netpay-indexable li a {
    color: #d96800;
  }
  @media (max-width: 600px) {
    #netpay-indexable {
      padding: 16px 16px 36px;
    }
    #netpay-indexable nav {
      gap: 4px;
      margin-bottom: 30px;
      padding: 10px;
    }
    #netpay-indexable nav a {
      min-height: 36px;
      padding: 6px 9px;
      font-size: 13px;
    }
    #netpay-indexable > section {
      padding: 18px;
    }
  }
</style>`;

function applyIndexHead(html, page) {
  const safeTitle = escapeHtml(page.title);
  const safeDescription = escapeHtml(page.description);
  const canonical = escapeHtml(absolute(page.path));
  const image = `${siteUrl}/og-image.png`;
  let next = html.replace(/<title>[^<]*<\/title>/, `<title>${safeTitle}</title>`);
  next = replaceTag(next, /<meta name="description" content="[^"]*">/, `<meta name="description" content="${safeDescription}">`);
  next = replaceTag(
    next,
    /<meta name="robots" content="[^"]*">/,
    '<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1">',
  );
  next = replaceTag(
    next,
    /<meta name="googlebot" content="[^"]*">/,
    '<meta name="googlebot" content="index,follow,max-image-preview:large">',
  );
  next = replaceTag(next, /<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${canonical}">`);
  next = replaceTag(next, /<meta property="og:type" content="[^"]*">/, '<meta property="og:type" content="website">');
  next = replaceTag(next, /<meta property="og:site_name" content="[^"]*">/, '<meta property="og:site_name" content="Netpay">');
  next = replaceTag(next, /<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${safeTitle}">`);
  next = replaceTag(
    next,
    /<meta property="og:description" content="[^"]*">/,
    `<meta property="og:description" content="${safeDescription}">`,
  );
  next = replaceTag(next, /<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${canonical}">`);
  next = replaceTag(next, /<meta property="og:image" content="[^"]*">/, `<meta property="og:image" content="${image}">`);
  next = replaceTag(next, /<meta name="twitter:card" content="[^"]*">/, '<meta name="twitter:card" content="summary_large_image">');
  next = replaceTag(next, /<meta name="twitter:title" content="[^"]*">/, `<meta name="twitter:title" content="${safeTitle}">`);
  next = replaceTag(
    next,
    /<meta name="twitter:description" content="[^"]*">/,
    `<meta name="twitter:description" content="${safeDescription}">`,
  );
  next = replaceTag(next, /<meta name="twitter:image" content="[^"]*">/, `<meta name="twitter:image" content="${image}">`);
  const gtm = next.includes('GTM-WNP9T7ZJ') ? '' : GTM_SNIPPET;
  next = next.replace(
    '</head>',
    `${INDEXABLE_STYLES}${gtm}<script type="application/ld+json">${jsonLd(page)}</script></head>`,
  );
  return next;
}

function navHtml() {
  return `<nav aria-label="Primary">${NAV.map(
    ([label, href]) => `<a href="${absolute(href)}">${escapeHtml(label)}</a>`,
  ).join(' ')}</nav>`;
}

function pageBody(page) {
  const related = services
    .map((service) => {
      const href = SERVICE_PATHS[service.slug] || `/buy/${service.slug}`;
      return `<li><a href="${absolute(href)}">${escapeHtml(service.title)}</a></li>`;
    })
    .join('');
  const sections =
    page.path === '/'
      ? services
          .map((service) => {
            const href = SERVICE_PATHS[service.slug] || `/buy/${service.slug}`;
            return `<section><h2><a href="${absolute(href)}">${escapeHtml(service.title)}</a></h2><p>${escapeHtml(service.description)}</p></section>`;
          })
          .join('')
      : '';
  const crumb =
    page.path === '/'
      ? ''
      : `<nav aria-label="Breadcrumb"><a href="${siteUrl}/">Home</a> / ${escapeHtml(page.h1 || page.title.split('|')[0].trim())}</nav>`;
  const h1 = page.h1 || (page.path === '/' ? 'Bills made simple for a smarter you.' : page.title.split('|')[0].trim());
  return `<main id="netpay-indexable">
    ${navHtml()}
    ${crumb}
    <h1>${escapeHtml(h1)}</h1>
    <p>${escapeHtml(page.description)}</p>
    ${page.path === '/' ? `<p>${escapeHtml(heroValue)}</p><p>Netpay is the digital payments brand of Netpay World Enterprise Ltd.</p>` : ''}
    ${sections}
    <section><h2>Netpay services</h2><ul>${related}</ul></section>
  </main>`;
}

function writeHtmlFile(filePath, html) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, html);
}

const indexPath = path.join(distDir, 'index.html');
const exportedHtml = fs.readFileSync(indexPath, 'utf8');

function renderPage(page, includeBody = true) {
  let html = applyIndexHead(exportedHtml, page);
  if (!includeBody) return html;

  const body = pageBody(page);
  if (html.includes('<div id="root"></div>')) {
    html = html.replace('<div id="root"></div>', `<div id="root">${body}</div>`);
  } else {
    html = html.replace('</body>', `${body}</body>`);
  }
  return html;
}

const home = pages.find((page) => page.path === '/');
if (!home) {
  throw new Error('Homepage SEO entry was not found');
}
writeHtmlFile(indexPath, renderPage(home, false));

const staticPages = [
  ...pages.filter((page) => page.path !== '/'),
  ...features,
  {
    path: '/search',
    title: 'Search Netpay services',
    h1: 'Search Netpay',
    description: 'Search Netpay for airtime, data, electricity, cable TV, education payments, wallet funding and transfers.',
  },
];

for (const page of staticPages) {
  const relative = page.path.replace(/^\//, '');
  writeHtmlFile(path.join(distDir, `${relative}.html`), renderPage(page));
}

const sitemapPages = [home, ...staticPages.filter((page) => page.path !== '/search')];
const today = new Date().toISOString().slice(0, 10);
const urls = sitemapPages
  .map(
    (page) => `  <url>
    <loc>${absolute(page.path)}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${page.path === '/' ? 'weekly' : 'monthly'}</changefreq>
    <priority>${priorityFor(page.path)}</priority>
  </url>`,
  )
  .join('\n');
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;

const robots = `User-agent: *
Allow: /

Disallow: /sign-in-pin
Disallow: /setup-pin
Disallow: /setup-biometric
Disallow: /change-pin
Disallow: /change-password
Disallow: /forgot-pin
Disallow: /forget-password
Disallow: /reset-password
Disallow: /email-verification
Disallow: /delete-account
Disallow: /edit-profile
Disallow: /notifications
Disallow: /statement-of-account
Disallow: /security
Disallow: /referral
Disallow: /transaction-details
Disallow: /transactions
Disallow: /profile
Disallow: /pay-bills
Disallow: /transfer
Disallow: /add-money
Disallow: /add-money-callback
Disallow: /payment-success
Disallow: /transfer-success
Disallow: /flight-booking
Disallow: /flight-results
Disallow: /flight-details
Disallow: /flight-traveller-info
Disallow: /flight-fare-rules
Disallow: /flight-booking-success
Disallow: /chatgpt
Disallow: /open/

Sitemap: ${siteUrl}/sitemap.xml
`;

fs.writeFileSync(path.join(distDir, 'robots.txt'), robots);
fs.writeFileSync(path.join(distDir, 'sitemap.xml'), sitemap);
fs.writeFileSync(path.join(publicDir, 'robots.txt'), robots);
fs.writeFileSync(path.join(publicDir, 'sitemap.xml'), sitemap);

const htmlRoutes = staticPages.map((page) => ({
  src: page.path,
  dest: `${page.path}.html`,
}));

const vercelConfig = {
  version: 2,
  routes: [
    { src: '/landing', status: 308, headers: { Location: '/' } },
    { src: '/about-us', status: 308, headers: { Location: '/about' } },
    { src: '/contact-us', status: 308, headers: { Location: '/contact' } },
    { src: '/buy/airtime', status: 308, headers: { Location: '/airtime' } },
    { src: '/buy/data', status: 308, headers: { Location: '/data' } },
    { src: '/buy/wallet', status: 308, headers: { Location: '/wallet' } },
    {
      src: '/sw.js',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Service-Worker-Allowed': '/',
      },
      continue: true,
    },
    {
      src: '/manifest.webmanifest',
      headers: { 'Content-Type': 'application/manifest+json' },
      continue: true,
    },
    { handle: 'filesystem' },
    ...htmlRoutes,
    { src: '/(.*)', dest: '/index.html' },
  ],
};

fs.writeFileSync(path.join(distDir, 'vercel.json'), `${JSON.stringify(vercelConfig, null, 2)}\n`);
fs.writeFileSync(path.join(mobileDir, 'vercel.json'), `${JSON.stringify(vercelConfig, null, 2)}\n`);

for (const file of ['og-image.png', 'logo.png', 'manifest.webmanifest', 'sw.js', 'pwa-192.png', 'pwa-512.png', 'apple-touch-icon.png']) {
  const from = path.join(publicDir, file);
  const to = path.join(distDir, file);
  if (fs.existsSync(from)) fs.copyFileSync(from, to);
}

console.log(`[write-seo-files] Wrote ${sitemapPages.length} public URLs for ${siteUrl}`);
