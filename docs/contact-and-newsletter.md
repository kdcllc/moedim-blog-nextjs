# Contact form and newsletter

Setup guide for the `/contact` form and the new-post email newsletter. The infrastructure is provisioned by the manually started `Infrastructure` workflow (`.github/workflows/infra.yml`). You do one thing by hand: the one-time Azure sign-in trust below.

## How it works

- **Contact:** the form on `/contact` posts to an Azure Function in `api/` (managed Functions of the Static Web App), which sends the message to `CONTACT_TO` through Azure Communication Services (ACS) email.
- **Subscribe:** the form posts to a Function, which stores an unconfirmed sign-up in the `subscribers` table and emails a confirmation link. Following the link confirms it. Every newsletter email carries a signed unsubscribe link (confirmation emails do not need one).
- **Newsletter:** after each successful Deploy, hourly on Sundays only (cron `17 * * * 0`, UTC), or on demand, the `Newsletter` workflow (`.github/workflows/newsletter.yml`) runs `node api/scripts/notify-subscribers.mjs`. It sends each new post to confirmed subscribers, once. All sending runs in the single `newsletter` concurrency group, so no reader gets a post twice.
- **Spam check:** the contact form needs JavaScript. It loads a question from `GET /api/challenge` (`{ ok, question: "a + b", token }`, operands 1-9, `Cache-Control: no-store`). The token is stateless and HMAC-signed with a key derived from `UNSUB_SECRET_KEY` (no extra app setting), is valid for 10 minutes and does not contain the answer. `POST /api/contact` sends mail only when the token is valid, unexpired and at least 3 seconds old, the answer is correct, and the message has at most 2 links. Otherwise it returns 400 `invalid` with a field code (JSON), or a 303 to `/contact/error` (form post). The form shows a "New question" button and refreshes the question after a wrong or expired answer and after a successful send.
- **Rate limits:** contact and subscribe requests are limited per visitor using the `ratelimits` table (IP hashed with `IP_HASH_SALT`). On contact, the honeypot still answers with silent success first, then field validation and the challenge run before the message limiter, so submissions that fail validation or the challenge do not use the 5-per-window message quota. Wrong answers count against a separate limiter (30 failures per hour per IP hash, key prefix `cf:`); at that limit every submission that passes the honeypot and field validation is refused with 429 `rate_limited`, correct answers included.
- **First deploy:** the first run seeds the `sentposts` table with the existing posts, so there is no email blast.

## One-time setup

### 1. One-time Azure trust

The Infrastructure and Newsletter workflows sign in to Azure with OIDC (no client secret). Create an app registration with a federated credential for the `production` environment, and let it manage one resource group. The infra workflow creates the resources in that group and reads keys and app settings there, so `Contributor` on the group is enough.

```bash
az login
SUB=$(az account show --query id -o tsv)
az group create --name moedim-blog-rg --location westus2   # skip if it already exists; the workflow cannot create it
APP_ID=$(az ad app create --display-name moedim-blog-github --query appId -o tsv)
az ad sp create --id "$APP_ID"
az ad app federated-credential create --id "$APP_ID" --parameters '{
  "name": "github-production",
  "issuer": "https://token.actions.githubusercontent.com",
  "subject": "repo:<owner>/<repo>:environment:production",
  "audiences": ["api://AzureADTokenExchange"]
}'
az role assignment create --assignee "$APP_ID" --role Contributor \
  --scope "/subscriptions/$SUB/resourceGroups/moedim-blog-rg"
az account show --query tenantId -o tsv   # tenant ID
```

In GitHub, under Settings -> Environments -> `production`, add these environment secrets (not repository secrets):

- `AZURE_CLIENT_ID`: `$APP_ID`
- `AZURE_TENANT_ID`: the tenant ID printed above
- `AZURE_SUBSCRIPTION_ID`: `$SUB`
- `CONTACT_TO`: the inbox that receives contact messages

Optional repository or environment variables `SWA_NAME` and `SWA_RESOURCE_GROUP` (defaults `moedim-blog` and `moedim-blog-rg`) tell the Newsletter workflow where the app settings live. If you change the resource group, use the same name in the workflow inputs and in the role assignment scope.

### 2. Run the Infrastructure workflow

Actions -> Infrastructure -> Run workflow (from `master`). It requires the resource group to exist already (created in step 1, because a Contributor-on-group identity cannot create groups; it fails with an error otherwise). The `location` input (default `westus2`) is used for the resources and overrides the parameters file. It then deploys `infra/main.bicep`, and sets the Static Web App application settings (`ACS_CONNECTION_STRING`, `STORAGE_CONNECTION_STRING`, `MAIL_FROM`, `SITE_URL`, `CONTACT_TO`, `IP_HASH_SALT`, `UNSUB_SECRET_KEY`). All secret values are masked and never printed. It is safe to re-run: it never overwrites an existing `IP_HASH_SALT` or `UNSUB_SECRET_KEY`, and keeps an existing `CONTACT_TO` when the secret is empty. It never deploys site content. The Static Web App (`moedim-blog` by default) must already exist, as deployment to it already requires.

### 3. Deploy

Deploy (push to master). The first Newsletter run seeds existing posts. The Newsletter workflow reads its secrets from the Static Web App application settings by OIDC login, so the Functions and the workflow share the only copy. Until the Azure secrets and settings exist, it prints a notice and skips, so deploys keep working. `environment: production` gives the job the production secrets, and GitHub records a deployment for each run (about 24 each Sunday, plus one per successful Deploy and per manual start on `master`). Do not add required reviewers to that environment, or the Newsletter runs will wait for approval.

### Without the workflow

The same result by hand (keep values out of files and chat):

```bash
az deployment group create -g <rg> -f infra/main.bicep -p @infra/main.parameters.example.json
az extension add --name communication
az communication list-key --name <communicationServiceName> -g <rg> --query primaryConnectionString -o tsv
az storage account show-connection-string --name <storageAccountName> -g <rg> -o tsv
openssl rand -base64 32   # once for IP_HASH_SALT, once for UNSUB_SECRET_KEY
az staticwebapp appsettings set --name <app> --setting-names \
  ACS_CONNECTION_STRING=<acs-connection-string> MAIL_FROM=<mailFrom output> CONTACT_TO=<your inbox> \
  STORAGE_CONNECTION_STRING=<storage-connection-string> SITE_URL=https://moedim.dev \
  IP_HASH_SALT=<random> UNSUB_SECRET_KEY=<random>
```

The Newsletter workflow still needs the three `AZURE_*` secrets, since it reads the settings from the app.

## Limits

The Azure-managed sender allows 10 emails per hour and 5 per minute per subscription, shared by contact, confirmation and newsletter mail. Each newsletter run therefore sends at most 6, and the Newsletter workflow finishes larger lists over several runs. Each run first deletes expired unconfirmed sign-ups and old rate-limit rows, and sends a post only once its page is live (HTTP 200).

### Upgrade path

Add a custom domain (for example `moedim.dev`) to the Email service, verify the SPF and DKIM DNS records, switch the `MAIL_FROM` app setting (the only copy; the Newsletter workflow reads it from the Static Web App), then request a quota increase and raise `--max`. The workflow runs the CLI with the default of 6. To raise it, add `--max <n>` to the run line in `.github/workflows/newsletter.yml`; the CLI caps it at 10, and higher values need a code change.

## Never rotate `UNSUB_SECRET_KEY`

It signs unsubscribe links, derives subscriber keys, and also derives the contact-form challenge key. Rotating it orphans every subscriber and voids every unsubscribe link already sent. Never change the app setting. The Infrastructure workflow keeps an existing value, and the Newsletter workflow reads it from the app, so there is only one copy.

## Local development

```bash
cp api/local.settings.example.json api/local.settings.json   # fill in values; the file is git-ignored
npm ci --prefix api
cd api && func start
```

`swa start` (see `swa-cli.config.json`, `apiLocation: api`) serves the site and Functions together. Preview the sender without sending: `node api/scripts/notify-subscribers.mjs --dry-run`.

## Privacy summary

Contact messages are emailed to `CONTACT_TO`, not stored. A subscription keeps the email address, the subscribe and confirm dates, and the confirmation hash and expiry until unsubscribe. Unconfirmed sign-ups are deleted within about two weeks. Rate limiting stores a salted one-way hash of the visitor IP; those rows are deleted within about a week. These times depend on the Newsletter workflow running: a missed Sunday adds about a week. Delivery records keyed by a one-way code of the address remain after unsubscribe, so re-subscribing never repeats an article. Nothing is shared with third parties other than Azure as the processor.

## Costs

ACS email is billed per email sent (small for a blog). Table Storage costs pennies per month.

## Post-deploy check

After the first deploy, submit the contact form once and confirm the `ratelimits` table gains rows (Table Storage accepts them). Also confirm `/contact` shows a math question. Later, confirm the Sunday Newsletter sweep removes old rows.

## Troubleshooting

- Confirmation email missing: check spam; the Azure-managed sender is often filtered.
- The contact form shows no question (submit stays disabled): check that `GET /api/challenge` answers 200 JSON, and that the required app settings exist, including `UNSUB_SECRET_KEY` (the challenge is signed with a key derived from it).
- Missing app settings make the API return 500 JSON (`server`), or a 303 to `/contact/error` for form posts. Check the Function log for `missing app setting(s)`.
- The Newsletter run shows a notice "not configured yet": add the missing `AZURE_*` production environment secrets, or run the Infrastructure workflow to set the missing Static Web App application settings.
- The Infrastructure run fails with `Missing production environment secret(s)` or `CONTACT_TO is not set`: add them under the `production` environment, then re-run. A login or role error means the federated credential subject or the `Contributor` assignment is wrong (see One-time Azure trust).
- The newsletter CLI prints only an error code on unexpected failures (no message, so secrets stay out of the logs). To diagnose, check the format of the secrets and run `node api/scripts/notify-subscribers.mjs --dry-run` locally with the same values. Exit codes: 0 ok or throttled, 1 a send failure or an unexpected error (only the error code is printed), 2 usage or config.
