# Contact form and newsletter

Setup guide for the `/contact` form and the new-post email newsletter. Nothing here is provisioned automatically: you run the commands below once.

## How it works

- **Contact:** the form on `/contact` posts to an Azure Function in `api/` (managed Functions of the Static Web App), which sends the message to `CONTACT_TO` through Azure Communication Services (ACS) email.
- **Subscribe:** the form posts to a Function, which stores an unconfirmed sign-up in the `subscribers` table and emails a confirmation link. Following the link confirms it. Every newsletter email carries a signed unsubscribe link (confirmation emails do not need one).
- **Newsletter:** after each successful Deploy, hourly, or on demand, the `Newsletter` workflow (`.github/workflows/newsletter.yml`) runs `node api/scripts/notify-subscribers.mjs`. It sends each new post to confirmed subscribers, once. All sending runs in the single `newsletter` concurrency group, so no reader gets a post twice.
- **Rate limits:** contact and subscribe requests are limited per visitor using the `ratelimits` table (IP hashed with `IP_HASH_SALT`).
- **First deploy:** the first run seeds the `sentposts` table with the existing posts, so there is no email blast.

## One-time setup

1. Provision the resources (resource group must exist):

   ```bash
   az deployment group create -g <rg> -f infra/main.bicep -p @infra/main.parameters.example.json
   ```

   The outputs give `communicationServiceName`, `storageAccountName` and `mailFrom` (an Azure-managed sender address).

2. Fetch the connection strings (keep them out of files and chat). `az communication list-key` needs the `communication` Azure CLI extension (`az extension add --name communication`):

   ```bash
   az communication list-key --name <communicationServiceName> -g <rg> --query primaryConnectionString -o tsv
   az storage account show-connection-string --name <storageAccountName> -g <rg> -o tsv
   ```

3. Generate random values:

   ```bash
   openssl rand -base64 32   # run once for IP_HASH_SALT, once for UNSUB_SECRET_KEY
   ```

4. Set the Static Web App application settings:

   ```bash
   az staticwebapp appsettings set --name <app> --setting-names \
     ACS_CONNECTION_STRING=<acs-connection-string> \
     MAIL_FROM=<mailFrom output> \
     CONTACT_TO=<your inbox> \
     STORAGE_CONNECTION_STRING=<storage-connection-string> \
     SITE_URL=https://moedim.dev \
     IP_HASH_SALT=<random> \
     UNSUB_SECRET_KEY=<random>
   ```

5. In GitHub, under the `production` environment, add secrets `ACS_CONNECTION_STRING`, `STORAGE_CONNECTION_STRING` and `UNSUB_SECRET_KEY` (it must equal the app setting) and the variable `MAIL_FROM`. They must be environment secrets, not repository secrets. Until all four are set, the Newsletter workflow prints a notice and skips, so deploys keep working. `environment: production` in `newsletter.yml` gives the job the production secrets, and GitHub records a deployment for each run (about 24 a day). Do not add required reviewers to that environment, or the hourly runs will wait for approval.

6. Deploy (push to master). The first Newsletter run seeds existing posts.

## Limits

The Azure-managed sender allows 10 emails per hour and 5 per minute per subscription, shared by contact, confirmation and newsletter mail. Each newsletter run therefore sends at most 6, and the hourly Newsletter workflow finishes larger lists over several hours. Each run first deletes expired unconfirmed sign-ups and old rate-limit rows, and sends a post only once its page is live (HTTP 200).

### Upgrade path

Add a custom domain (for example `moedim.dev`) to the Email service, verify the SPF and DKIM DNS records, switch `MAIL_FROM` (app setting and GitHub variable), then request a quota increase and raise `--max`. The hourly workflow runs the CLI with the default of 6. To raise it, add `--max <n>` to the run line in `.github/workflows/newsletter.yml`; the CLI caps it at 10, and higher values need a code change.

## Never rotate `UNSUB_SECRET_KEY`

It signs unsubscribe links and also derives subscriber keys. Rotating it orphans every subscriber and voids every unsubscribe link already sent. Keep the app setting and the GitHub secret identical, forever.

## Local development

```bash
cp api/local.settings.example.json api/local.settings.json   # fill in values; the file is git-ignored
npm ci --prefix api
cd api && func start
```

`swa start` (see `swa-cli.config.json`, `apiLocation: api`) serves the site and Functions together. Preview the sender without sending: `node api/scripts/notify-subscribers.mjs --dry-run`.

## Privacy summary

Contact messages are emailed to `CONTACT_TO`, not stored. A subscription keeps the email address, the subscribe and confirm dates, and the confirmation hash and expiry until unsubscribe. Unconfirmed sign-ups are deleted after about 7 days. Rate limiting stores a salted one-way hash of the visitor IP; those rows are deleted within about 3 hours. Delivery records keyed by a one-way code of the address remain after unsubscribe, so re-subscribing never repeats an article. Nothing is shared with third parties other than Azure as the processor.

## Costs

ACS email is billed per email sent (small for a blog). Table Storage costs pennies per month.

## Post-deploy check

After the first deploy, submit the contact form once and confirm the `ratelimits` table gains rows (Table Storage accepts them). Later, confirm the hourly sweep removes old rows.

## Troubleshooting

- Confirmation email missing: check spam; the Azure-managed sender is often filtered.
- Missing app settings make the API return 500 JSON (`server`), or a 303 to `/contact/error` for form posts. Check the Function log for `missing app setting(s)`.
- The Newsletter run shows a notice "not configured yet": add the missing `production` environment secrets or variable.
- The newsletter CLI prints only an error code on unexpected failures (no message, so secrets stay out of the logs). To diagnose, check the format of the secrets and run `node api/scripts/notify-subscribers.mjs --dry-run` locally with the same values. Exit codes: 0 ok or throttled, 1 a send failure or an unexpected error (only the error code is printed), 2 usage or config.
