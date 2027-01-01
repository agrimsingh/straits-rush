# OneMap API terms review

Reviewed 29 December 2026, before any authenticated call. This is an engineering reading of the published terms, not legal advice. Scope: the 2D Search, Reverse Geocode and Themes APIs only. OneMap 3D is excluded by project rule regardless of terms.

## Verdict

All three requested uses are allowed for data from these three APIs, on condition that the game shows attribution, that personal data is excluded, and that the game claims no official status or endorsement.

| Use | Allowed | Conditions |
| --- | --- | --- |
| Cache and store responses internally | Yes | No credentials or tokens in the cache |
| Ship derived positions and matches (geocoded x/z, matches against existing buildings) | Yes, in a public game | Attribution |
| Ship names, addresses and postcodes | Yes, in a public game | Attribution; the licence grants no trademark rights in building or brand names |
| Ship theme points | Yes, in a public game | Attribution; links, photos and any contact details dropped |
| Personal data | No | Excluded by both documents |

The machine-readable version is `policy.json` (`"verdict": "ship-allowed"`). Each output file carries a `policy` object, and each item carries `source` and `licence`, so values taken from OneMap stay identifiable if they are merged into another layer.

## Documents that govern API use

1. API Terms of Service (linked as "API Terms of Use"): https://www.onemap.gov.sg/legal/apitermsofservice.html
2. Singapore Open Data Licence v1.0: https://www.onemap.gov.sg/legal/opendatalicence.html
3. Registration acknowledgement: https://www.onemap.gov.sg/apidocs/register and https://www.onemap.gov.sg/apidocs/registerconfirm
4. OneMap website Terms of Use: https://www.onemap.gov.sg/legal/termsofuse.html
5. Individual API pages and SLA guidance, cited below.

The registration form says: "By registering for an account, I acknowledge and accept the Privacy Statement, Open Data Policy and API Terms Of Use of OneMap." "Open Data Policy" is plain text there, with no link, and OneMap publishes no separate document by that name. The only open-data document in the API portal's navigation, and the one the API Terms incorporate, is the Singapore Open Data Licence, so this review treats that as the Open Data Policy. No separate "Developer Agreement" is published either. The confirmation step says "By confirming, I agree to the API Terms of service of OneMap" and links to document 1.

None of the legal pages shows a revision date.

## Clauses by topic

### Which licence covers the data
API Terms, Acceptance: "The Agency may offer datasets through an API. Use of the datasets is governed by the Singapore Open Data Licence. The service through which you may access datasets via APIs is subject to these API terms of service ("Terms of Service")."

API Terms, What you can do: "You can use, access, call, command, query or request the API, whether commercially or non-commercially ("Use")."

API Terms, Limitations: "These Terms of Service do not grant you any rights over: any personal data should any personal data be included or exposed through the APIs, inadvertently or otherwise; and any intellectual property found in content accessible through the APIs." The Terms themselves grant access only. Rights in the content come from the Open Data Licence, per the Acceptance clause.

### Caching, storage and redistribution in a public game
Licence, Acceptance & Grant: "The Agency grants you a worldwide, perpetual, royalty-free, non-exclusive licence to Use the datasets, subject to the terms of this Licence."

Licence, What you can do: "You can use, access, download, copy, distribute, transmit, modify and adapt the datasets, or any derived analyses or applications, whether commercially or non-commercially ("Use")."

Licence: "You may grant a sub-licence of the datasets if this is necessary to enable users of your application and/or website ("your Sub-Licensees"), to use your application or access your website." and "If your Sub-Licensees require additional rights, your application and/or website should direct your Sub-Licensees to obtain the appropriate licence at onemap.gov.sg."

Licence, Limitations: "This Licence does not grant you any rights over: any personal data in the dataset; third party rights that the Agency is not authorised to license; and patents, trademarks and design rights. You must not Use the datasets in a way that suggests any official status or that an Agency endorses you or your Use of the datasets. This Licence does not grant any rights to Downstream Sub-Licensees."

Licence, Attribution: "You must include in your products, applications or websites that Use the datasets, a conspicuous notice acknowledging the source of the datasets and including a link to the most recent version of this Licence." The pattern given is "[Contains information from {name of dataset} accessed on {date of access of dataset} from {source of data} which is made available under the terms of the Singapore Open Data Licence version 1.0 {URL link to licence}]". Filled-in notices are in `ATTRIBUTION.md` and in each output file.

Licence, Indemnity: "You shall indemnify the Agency against all liabilities, damages, costs (including legal costs) and expenses arising directly or indirectly from: any claim made by a third party in connection with your Use of the datasets; your violation of any rights of another person; or any claim made by a third party in connection with the third party's Use of the datasets or any derived analyses or applications which you have provided." The API Terms carry a parallel indemnity.

Licence, Definitions: ""Dataset" includes any data, or information within the dataset, that is offered for use under the terms of this Licence."

### Bulk harvesting and building a database
Neither document has a clause on harvesting, scraping or compiling a database. The "download, copy … adapt" grant covers holding a compiled extract. The applicable limits are:

- API Terms, Additional Conditions: "Your right to Use APIs may be subject to additional terms, including limitations on Use, found on the individual pages of each API. You agree that an Agency may monitor your Use of the API to improve the service, track usage, to ensure compliance with these Terms of Service, or for security purposes."
- Same: "You agree to Use the API in accordance to the Agency's published technical and other specifications, including all security requirements and procedures. You shall not interfere with or disrupt the API or the servers or networks providing the API."
- Same: "The Agency may terminate these Terms of Service or suspend your access to the API for any reason whatsoever. Upon such termination or suspension, you shall immediately stop Using the API."
- Reverse Geocode page, https://www.onemap.gov.sg/apidocs/reversegeocode: "The maximum buffer/radius is 500m for buildings and 20m for roads. … By default, the system will return a maximum of 10 nearest buildings." and "429 - API limit(s) exceeded."
- Search page, https://www.onemap.gov.sg/apidocs/search: "429 - API limit exceeded."
- Themes page, https://www.onemap.gov.sg/apidocs/themes: "OneMap has over 100 thematic layers that users can retrieve via API. These thematic layers are provided by various government agencies. Use this API for location analysis or developing applications that bring out the livability of an area."
- Rate guidance, https://www.onemap.gov.sg/apidocs/docs/workshopaug2025: "Users onboard the token-based authentication will have a higher API call limit capped at 250; and further request for higher limits can be discussed on a case-by-case basis." The post gives no unit. The slides linked from that post (OneMap_API_Workshop_Presentation_260825.pdf, slide 30) say "(All token-based APIs have a call limit of 300 calls per minute)".
- https://www.onemap.gov.sg/apidocs/docs/tokenmanagement: "Efficient Token Use: Avoid repeated calls to /getToken to prevent rate-limiting bans."

The Search, Reverse Geocode and Themes pages contain no other restrictions on use.

What this pipeline does: one token per run, held in memory; at most 2.5 requests per second by default (150 per minute; never more than 3); exponential backoff on 429 and 5xx, honouring `Retry-After`; a cap on calls per run; responses cached indefinitely until deleted; queries only for the requested area and the records that need them. An authentication failure or a 403 on search or reverse geocoding stops the run.

### Reverse engineering
The API Terms and the Licence contain no reverse-engineering clause. The related clauses are "You shall not exploit any vulnerability of the API or servers, inject any unauthorised or malicious scripts, codes, commands, queries or requests, or introduce any Unauthorised Code through the API." and "All intellectual property rights subsisting in or used in connection with the APIs are the property of the Agency." The client calls only documented endpoints on a fixed allowlist.

### Machine processing
There is no prohibition. The Licence expressly allows modifying and adapting "the datasets, or any derived analyses or applications". The API Terms define an API Client as "any of your software, applications, websites or systems that Use the APIs", and SLA publishes an official interface for automated agents (https://www.onemap.gov.sg/apidocs/mcp: "Connect AI agents to Singapore's national map platform…"). That MCP interface is not used here.

### Credentials
API Terms: "When you Use the API, you must utilise the access control credentials issued to you if applicable. You agree to keep such credentials secure and confidential. You shall not mis-present or mask your API Client's identity when Using the API." Credentials come from environment variables and go only to `https://www.onemap.gov.sg/api/auth/post/getToken`. Redirects are refused, the token stays in memory, and requests carry an honest `User-Agent`.

## The general website Terms of Use

The website terms are stricter and are quoted for completeness. They send API developers elsewhere: "If you are interested in the material on the Site and you wish to use or start building your own Web Application(s) using the API and the Data, then you will need to complete the online registration process and as part of that process click to accept the terms of the Developer Agreement."

- 2(b): "You may access and use this Site, the SLA Data and SLA Material in the manner permitted in these Terms of Use only."
- 3(a): "SLA grants to you a non-transferable, non-exclusive, royalty-free, revocable licence to access, view, download, print or otherwise use the SLA Data and the SLA Material for any usage, subject to the terms and conditions set out in these Terms of Use."
- 3(b)(i): "Except as expressly permitted in Clause 3(a) above, you shall not: store, download, archive, print, distribute, publicly display, reproduce, publish, post, communicate, copy, modify, edit, translate, adapt, transmit, upload in any medium or combine or integrate with or incorporate into any other materials, any part of the Site or any SLA Data or SLA Material".
- 5(e): you shall not use it "to send, upload, post, store, publish, email, transmit or otherwise make available any Personal Data pertaining to any individual without that individual's valid consent". 5(f) forbids use "to impersonate another person or entity, or falsify or delete any author attributions or labels of the origin or source of any content".
- 6(c): "In the event of termination of this agreement for any reason whatsoever, you must not attempt to make any use of the Site or the SLA Data or SLA Material, and must promptly destroy and/or permanently erase all copies of the SLA Data and SLA Material in your possession, custody or control."
- 8(b): "You must not establish a link: … to any part of this Site other than the home page". The Licence's own requirement to link to the licence is more specific.
- 13(f): "This map is not an authority on international or other boundaries."

This review applies the specific API Terms and the Licence to API data. Nothing is taken from the OneMap website itself, its map tiles, or undocumented endpoints.

## Caveats for whoever ships this

- The Acceptance clause says "may offer" and the Licence defines a dataset as data "offered for use under the terms of this Licence". The individual API pages neither restate nor deny ODL coverage. This is the commonly accepted reading and the one the registration wording supports. Written confirmation can be requested from SLA at the contact address on the API portal if a commercial release needs certainty.
- HDB's description of HDB Property Information on data.gov.sg refers readers who need postal codes to SingPost. That note concerns HDB's own file. Postcodes here come from OneMap under its Open Data Licence, or from other open government files.
- Both documents impose an indemnity obligation on the user.
- Compatibility with ODbL: the Licence's attribution and indemnity clauses are widely regarded by OpenStreetMap contributors as awkward alongside ODbL. Outputs here sit in separate layers and every filled field records its source, so the combination can be treated as a collective database and OneMap values can be removed later. Do not upload these values to OpenStreetMap.
- Building addresses and postcodes are public property identifiers. No unit numbers, owners or licence-holder names are kept.
