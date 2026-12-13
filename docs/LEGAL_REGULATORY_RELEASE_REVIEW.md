# LYM Legal and Licensing Release Review

Date: 2026-12-13
Status: NOT CLEARED — entity and licence evidence not independently verified

This is a preliminary issue-spotting memo, not legal advice and not a legal opinion. The platform's exact legal classification depends on the contracting entity, customer locations, assets, fiat rails, custody model, matching role, and whether products include securities, derivatives, commodities, or foreign exchange.

## 1. United States — New York

If LYM receives, transmits, stores, holds, or controls virtual currency for customers, buys or sells virtual currency as a customer business, or performs exchange services for New York residents, New York DFS states that the activity generally requires a BitLicense or an appropriate New York Banking Law charter with virtual-currency authority.

A BitLicense does not automatically replace a separate New York money-transmitter licence for fiat-currency transmission. A New York limited-purpose trust company charter may have different authority and exemptions. The actual entity and its approved business scope must be checked against DFS records and licence conditions.

Official sources:
- NYDFS Virtual Currency Business Licensing and BitLicense FAQs: https://www.dfs.ny.gov/virtual_currency_businesses
- NYDFS Money Transmitter Licensing: https://www.dfs.ny.gov/apps_and_licensing/money_transmitters
- NY Banking Law Article 13-B and applicable DFS regulations must be reviewed by New York counsel.

## 2. United States — Federal

FinCEN's virtual-currency guidance explains that an administrator or exchanger that accepts/transmits convertible virtual currency or buys/sells it as a business can be a money services business/money transmitter unless an exclusion or exemption applies. Registration alone is not a substitute for state licensing.

The entity may need, depending on its actual activities:
- FinCEN MSB registration;
- a written, risk-based BSA/AML program and designated compliance officer;
- customer identification/KYC, sanctions screening, transaction monitoring, SAR/CTR reporting and recordkeeping;
- funds-transfer and travel-rule controls where applicable.

Official sources:
- FinCEN MSB registration: https://www.fincen.gov/resources/money-services-business-msb-registration/
- FinCEN convertible virtual currency guidance FIN-2013-G001: https://www.fincen.gov/resources/statutes-regulations/guidance/application-fincens-regulations-persons-administering
- FinCEN administrative ruling on virtual-currency trading platforms: https://www.fincen.gov/resources/statutes-regulations/administrative-rulings/request-administrative-ruling-application-0

If listed instruments are securities, security-based swaps, futures, commodity interests, or leveraged retail foreign exchange, additional SEC/CFTC/NFA and state-law analysis may apply. This requires product-by-product counsel classification; the generic label "currency" is not enough.

## 3. Mainland China

The PBOC-led Notice 银发〔2021〕237号 is published by the State Administration of Foreign Exchange and remains shown as effective in the official legal source. It describes fiat/virtual-currency exchange, virtual-currency-to-virtual-currency exchange, central-counterparty trading, matching/pricing services, and virtual-currency derivatives as prohibited illegal financial activities; it also states that overseas virtual-currency exchanges providing services to mainland residents through the internet are within the prohibition.

Accordingly, if LYM offers virtual-currency exchange, matching, custody, or related services to people in mainland China, this is a material legal blocker. Do not onboard, market to, or execute such activity for mainland residents unless qualified PRC counsel confirms a lawful, specifically authorized business model and applicable authorities permit it. A US entity or US website does not itself resolve this issue.

Official sources:
- SAFE publication of Notice 银发〔2021〕237号: https://www.safe.gov.cn/safe/2021/0924/19911.html
- PBOC/SAFE Q&A: https://www.safe.gov.cn/safe/2021/0924/22046.html
- Official legal database entry: https://neris.csrc.gov.cn/falvfagui/rdqsHeader/mainbody?navbarId=1&secFutrsLawId=cb35d8f836244974b72c3d88c6a93d73

## 4. Evidence required before legal clearance

The following facts are currently missing and cannot be inferred from a website, source repository, or verbal statement:
- Full legal name of the operating entity and every affiliate that contracts with customers.
- Place of incorporation, principal place of business, directors/controllers, and beneficial owners.
- Exact customer jurisdictions and geofencing policy.
- Exact asset list and product classification (spot virtual currency, fiat FX, securities, derivatives, stablecoins, tokenized assets).
- Whether LYM ever controls private keys, customer funds, omnibus wallets, or fiat accounts.
- Public regulator licence/charter numbers and exact approved activities.
- FinCEN MSB registration record, AML program ownership, independent AML testing, and state-by-state licensing matrix.
- Customer asset safeguarding, reserve, insurance/bond, reconciliation, and insolvency treatment.
- Any legal opinions or regulator no-action/approval letters that apply to this exact entity and exact service.

No certificate, password, private key, or sensitive document needs to be uploaded to this repository. Public entity names and public registry references are sufficient for an initial public-record check. A qualified lawyer must review non-public licence conditions and the actual customer contracts.

## 5. Release decision

NOT CLEARED. No legal licence verification has been completed for LYM because the operating legal entity and its public licence identifiers have not been supplied and no matching regulator record has been verified. The platform must remain unavailable for real-money transactions in any jurisdiction where authorization is uncertain or absent.
