'use strict';
const config = require('../config');
const { h } = require('./html');
const { layout, pageHero } = require('./layout');

const b = config.brand;
const entity = b.legalName || b.name;
const UPDATED = '13 December 2026';
const contactLine = h`${b.email ? h`email <a href="mailto:${b.email}">${b.email}</a>` : 'via our contact page'}${b.address ? h` or write to ${b.address}` : ''}`;

function legal(title, path, desc, content) {
  const body = h`${pageHero(title, 'Last updated: ' + UPDATED)}
<section class="section"><div class="container narrow prose legal">${content}</div></section>`;
  return layout({ title, path, body, desc });
}

function privacy() {
  return legal('Privacy Policy', '/privacy-policy', 'How NEXOVA GLOBAL collects, uses, stores and protects personal data submitted through this website.', h`
<p>${entity} ("we", "us", "NEXOVA GLOBAL") respects your privacy. This policy explains what personal data we collect through this website, why we collect it and your rights.</p>
<h2>1. Data controller</h2>
<p>The data controller is ${entity}. You can contact us ${contactLine}.</p>
<h2>2. Data we collect</h2>
<ul><li><strong>Enquiry data:</strong> name, company, email, phone/WhatsApp, country and city, product and order details, comments and any file you upload.</li>
<li><strong>Technical data:</strong> a one-way hashed (irreversible) version of your IP address for abuse prevention, and standard server logs (date, requested page, browser type).</li>
<li><strong>Cookies:</strong> essential cookies for security and, only with your consent, optional analytics cookies. See our <a href="/cookie-policy">Cookie Policy</a>.</li></ul>
<h2>3. Why we use your data</h2>
<ul><li>To respond to your enquiry and provide quotations or services (performance of a contract or steps prior to a contract).</li>
<li>To keep the website secure and prevent spam and abuse (our legitimate interests).</li>
<li>To understand website usage, only where you consent to analytics cookies.</li>
<li>To comply with legal obligations.</li></ul>
<p>We do not sell your personal data and we do not use it for unrelated marketing without your consent.</p>
<h2>4. Sharing your data</h2>
<p>We share data only where needed with service providers acting on our behalf (for example hosting, email delivery and, where you have asked us to source or ship goods, suppliers, inspectors, freight forwarders and customs brokers) and where required by law. Suppliers receive only the information needed to quote and fulfil your request.</p>
<h2>5. International transfers</h2>
<p>We operate from China and serve buyers worldwide, so your data may be processed in China and in other countries where we or our providers operate. Where required, we use appropriate safeguards for international transfers.</p>
<h2>6. Retention</h2>
<p>We keep enquiry data only as long as needed to handle your request and our legitimate business and legal needs, and normally delete unconverted enquiries after no more than 36 months. Uploaded files are deleted together with the related enquiry.</p>
<h2>7. Security</h2>
<p>This website uses HTTPS encryption, restricts access to enquiry data to authorised staff, validates and scans uploaded files, and applies spam and abuse protection. No method of transmission over the internet is completely secure, but we work to protect your data.</p>
<h2>8. Your rights</h2>
<p>Depending on where you live (for example under the GDPR, UK GDPR, or the laws of California, Canada, Australia or China) you may have the right to access, correct, delete or restrict the use of your data, to object to processing, to withdraw consent at any time and to lodge a complaint with your local data protection authority. To exercise these rights, contact us ${contactLine}.</p>
<h2>9. Children</h2>
<p>This website is intended for business users and is not directed at children.</p>
<h2>10. Changes</h2>
<p>We may update this policy from time to time. The date at the top shows when it was last revised.</p>`);
}

function terms() {
  return legal('Terms & Conditions', '/terms-and-conditions', 'Terms governing the use of the NEXOVA GLOBAL website and an overview of how our sourcing and coordination services are provided.', h`
<p>By using this website you agree to these terms. They apply to the website; the services we provide are governed by a written quotation or service agreement agreed with you.</p>
<h2>1. Our services and role</h2>
<p>NEXOVA GLOBAL provides sourcing, procurement, inspection coordination, factory visit and export coordination services. For each engagement we will confirm in writing whether we act as sourcing agent, purchasing agent, seller/exporter or coordinator, and identify the seller, exporter and importer of record and the customs broker.</p>
<p>Customs brokerage, freight forwarding, certification, laboratory testing and legal services are provided by independent, qualified third parties. We coordinate these services but do not provide them ourselves unless expressly stated and duly authorised.</p>
<h2>2. Enquiries and quotations</h2>
<p>Submitting an enquiry through the website does not create a contract. Quotations are valid for the period stated in them and are subject to supplier confirmation, availability and the compliance checks described below. A contract is formed only when both parties confirm the order and terms in writing.</p>
<h2>3. Fees, payment, cancellation and refunds</h2>
<p>Our fee model, payment methods and schedule, cancellation conditions and refund conditions are set out in your quotation or service agreement before an order is confirmed. Payments must only be made to bank accounts confirmed through our official channels. Please verify any change in payment details with us directly.</p>
<h2>4. Product compliance</h2>
<p>Export controls, destination-country standards, labelling, testing, certification, customs and import requirements differ by product and country. We will help identify these requirements before accepting an order, but we may decline products. Buyers remain responsible for ensuring that products may lawfully be imported, marketed and sold in their market. Information on this website is general and is not legal advice.</p>
<h2>5. Inspections and verification</h2>
<p>Supplier verification and inspection reports reflect the information available and the items observed at the time. They are not a warranty of future supplier performance or product quality.</p>
<h2>6. Website use</h2>
<p>You must not misuse the website, attempt to gain unauthorised access, introduce malicious code, scrape it in a way that burdens our systems, or submit false, misleading or unlawful content. We may block access where we detect abuse.</p>
<h2>7. Intellectual property</h2>
<p>All website content, including text, logos and design, belongs to us or our licensors and may not be copied or reused without permission. Files you submit remain yours; you grant us permission to use them to handle your enquiry and share them with suppliers as needed.</p>
<h2>8. Limitation of liability</h2>
<p>To the fullest extent permitted by law, we are not liable for indirect or consequential losses, or for acts or omissions of independent suppliers, carriers, brokers and other third parties. Nothing limits liability that cannot be limited by law. Liability under a service agreement is as stated in that agreement.</p>
<h2>9. Governing law and disputes</h2>
<p>Service agreements will state the governing law and dispute-resolution method. Use of this website is otherwise governed by the laws of the People\u2019s Republic of China, without affecting any mandatory consumer or data-protection rights you have under the laws of your country.</p>
<h2>10. Contact</h2>
<p>Questions about these terms: ${contactLine}.</p>`);
}

function cookies() {
  return legal('Cookie Policy', '/cookie-policy', 'The cookies NEXOVA GLOBAL uses and how to control them.', h`
<p>Cookies are small text files stored on your device. This website uses as few cookies as possible.</p>
<h2>Essential cookies</h2>
<table class="info-table"><thead><tr><th>Name</th><th>Purpose</th><th>Duration</th></tr></thead><tbody>
<tr><td>ng_csrf</td><td>Protects forms against cross-site request forgery</td><td>Session / 2 hours</td></tr>
<tr><td>ng_consent</td><td>Remembers your cookie choice (stored in your browser)</td><td>12 months</td></tr>
<tr><td>ng_admin</td><td>Staff-only login session (set only for authorised staff)</td><td>8 hours</td></tr></tbody></table>
<p>These are necessary for the site to operate securely and do not require consent.</p>
<h2>Analytics cookies</h2>
<p>${config.gaId ? 'If you click "Accept analytics", we load Google Analytics, which sets cookies to measure how visitors use the site. It is not loaded unless you consent.' : 'This website does not currently use analytics or advertising cookies. If this changes, analytics will only be loaded after you give consent.'}</p>
<h2>Managing cookies</h2>
<p>You can delete or block cookies in your browser settings; blocking essential cookies may stop forms from working. You can change your analytics choice at any time by clearing this site\u2019s data in your browser, after which the banner will appear again.</p>
<p>Questions: ${contactLine}.</p>`);
}

function disclaimer() {
  return legal('Website Disclaimer', '/disclaimer', 'Important information about the content on the NEXOVA GLOBAL website.', h`
<p>The information on this website is provided for general information only and may change without notice. We aim for accuracy but do not warrant that content is complete, current or error-free.</p>
<h2>No guarantee of product availability or compliance</h2>
<p>Product categories shown illustrate the kinds of goods we may source. They do not mean that every product can be exported from China or imported into every country, or that any product complies with the standards of your market. Requirements vary by item and destination and must be confirmed for each order.</p>
<h2>Not professional advice</h2>
<p>Nothing on this website is legal, customs, tax, financial or certification advice. Please consult qualified professionals for such matters.</p>
<h2>Third parties</h2>
<p>We coordinate independent suppliers, inspection companies, freight forwarders, customs brokers and laboratories. We are not responsible for their services except as stated in a written agreement with us. External links are provided for convenience and we do not control their content.</p>
<h2>Third-party names</h2>
<p>Names of trade fairs, marketplaces and platforms (such as Canton Fair, Yiwu, Amazon, Shopify or Alibaba) are used only to describe the services we support and belong to their respective owners. No affiliation or endorsement is implied.</p>
<h2>Limitation</h2>
<p>To the extent permitted by law, we accept no liability for loss arising from reliance on the content of this website.</p>`);
}

module.exports = { privacy, terms, cookies, disclaimer };
