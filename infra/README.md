# infra

Docker Compose files for local development, for browser checks, and for `stage` and `prod` on the server (ADR-0008). Creating the server, pushing the images, deploying and backups come later (#127).

| File | What |
| --- | --- |
| `docker-compose.yml` | Local development stack. See "Run everything locally" in the root `README.md`. |
| `docker-compose.verify.yml` | Verification stack for browser checks, with fictional data. See the root `README.md`. |
| `.env.example` | The variables the development stack reads from `infra/.env`, without values. |
| `deploy/compose.yml` | One environment on the server. `stage` and `prod` run the same file with each their own `.env`. |
| `deploy/.env.example` | The variables of an environment, without values. |
| `deploy/check.sh` | Runs `stage` and `prod` together on your own machine and checks them. Also runs in CI. |
| `proxy/compose.yml`, `proxy/Caddyfile` | Caddy in front of both environments: HTTPS and the only open ports. |
| `proxy/.env.example` | The proxy's variable, the domain. |

## stage and prod

```
              ports 80 and 443
                     |
                   Caddy                    project harvest-proxy
        stage.<domain>   app.<domain>
           /     \          /     \
         web     api      web     api       projects harvest-stage and harvest-prod
                  |                |
                  db               db       no way in or out except through the API
```

- Each environment is its own Compose project with its own database, volume, networks and passwords. They share nothing but the proxy, and cannot reach each other.
- On each host the web app is served at `/` and the API at `/api`, so they share the session cookie. Nothing else of the API is public.
- Every container has a memory limit, starts again by itself after a crash or a reboot, and keeps at most 3 log files of 10 MB.

| Container | Memory limit |
| --- | --- |
| API (at most 384 MB of it for the Java heap) | 1 GB |
| PostgreSQL | 384 MB |
| Web app | 64 MB |
| Caddy, shared | 128 MB |

Both environments and the proxy can use about 3 GB together, of the server's 4 GB. The one-off commands below start a second API container, which can use up to 1 GB more while it runs, so run one at a time. The limits are based on a measurement on a developer's machine. Measure again with `docker stats` after the first deploy.

### The API must never have an open port

The API trusts the `X-Forwarded-*` headers, which say who called and whether it was over HTTPS. Anyone who could reach it directly could write anything in them, e.g. another address or host name. It is safe only because:

- the API has no `ports` in `deploy/compose.yml`, so only the proxy can reach it. Never add one, not even for a moment to debug. Use `docker compose exec api curl http://localhost:8080/...` on the server instead.
- the proxy replaces `X-Forwarded-For`, `-Proto` and `-Host`, and removes `X-Forwarded-Port` and `Forwarded`, before a request reaches the API.

`deploy/check.sh` fails if anything but the proxy publishes a port.

**After the first deploy, check on the server that the API sees the client's real IP address.** It could not be checked on a Mac, where Docker shows its own gateway's address instead. If the server does the same, every user looks like one address in the API. Login and the block after wrong passwords do not depend on it, because the block counts per e-mail.

### Folders on the server

```
/opt/harvest/proxy/   compose.yml, Caddyfile and .env from infra/proxy
/opt/harvest/stage/   compose.yml and .env from infra/deploy
/opt/harvest/prod/    compose.yml and .env from infra/deploy
```

Copy each `.env.example` to `.env`, fill it in and make it readable only by the operator (`chmod 600 .env`). The files are never committed.

| Variable | Value |
| --- | --- |
| `DOMAIN` (proxy) | The domain without `app.` or `stage.`. Both names must point to the server, or Caddy cannot get certificates. |
| `ENVIRONMENT` | `stage` or `prod`. Names the project (`harvest-stage`), its network and its address in the proxy. |
| `APP_VERSION` | The version of both images, e.g. the number of the release. |
| `POSTGRES_DB`, `POSTGRES_USER` | Any name in lower case. |
| `POSTGRES_PASSWORD` | `openssl rand -hex 32`, a new one per environment. PostgreSQL only reads it when the database is created. |
| `BOOTSTRAP_*` | See "Create the first administrator". |

Compose reads `$` in a value as the start of a variable. Put a value with `$` in single quotes. `SESSION_COOKIE_SECURE` is not set on purpose: the cookies are then only sent over HTTPS.

### Start

The proxy goes first, because it creates the networks the environments use:

```sh
cd /opt/harvest/proxy && docker compose up -d
cd /opt/harvest/stage && docker compose up -d --wait
cd /opt/harvest/prod && docker compose up -d --wait
```

After a change to the `Caddyfile`, run `docker compose up -d --force-recreate` in the proxy's folder. Never delete the proxy's volume `caddy-data`: it holds the certificates, and Let's Encrypt limits how often new ones are issued.

### Create the first administrator

Do this once per environment, while its database has no users.

1. Fill in the four `BOOTSTRAP_*` variables in the environment's `.env`. Use the administrator's real e-mail in `prod`, and make the password with `openssl rand -hex 16`.
2. Run `docker compose up -d --wait`. The API creates the organisation and the administrator, who gets the roles `GARDENER` and `ADMIN`.
3. The administrator logs in and must choose their own password before they can do anything else. After that the bootstrap password no longer works. Do this right away: until then, anyone who has the bootstrap password can log in.
4. Remove the password from the server. Empty `BOOTSTRAP_ADMIN_PASSWORD` in `.env`, and run `docker compose up -d --wait` again. The second step matters: the running container keeps the old value until it is created again. It logs everyone out, because the sessions are in the API's memory.
5. Check that it is gone. This prints `BOOTSTRAP_ADMIN_PASSWORD=` with nothing after it:

   ```sh
   docker compose exec api env | grep BOOTSTRAP_ADMIN_PASSWORD
   ```

### Try it on your own machine

```sh
infra/deploy/check.sh          # build, start both environments, check, take everything down
infra/deploy/check.sh --keep   # the same, but leave it running to look at it
```

It needs ports 80 and 443, and uses the projects `harvest-verify-stage`, `harvest-verify-prod` and `harvest-verify-proxy` with fictional data, so the development stack is not touched. With `DOMAIN=localhost` Caddy issues the certificates itself, so a browser warns about them. The addresses are https://stage.localhost and https://app.localhost.

## Recover the administrator's password

Use this when an administrator has forgotten their password and no other administrator can reset it in the app (Brugere → Nulstil adgangskode). It runs on the server, as the operator who can run `docker compose` for the environment. It needs no secret in the repository or in `.env`: the API makes a random temporary password and shows it once.

> **The temporary password is printed in the terminal.** Run the command in an interactive SSH session only. Do not run it through tools that log or store their output: CI or GitHub Actions, an Ansible task, `tee`, `script`, a recorded or shared terminal session, or a log collector reading the terminal. Clear the terminal afterwards. Anyone who can read the output can log in as the administrator until they choose their own password.

1. Open a shell on the server in the folder of the environment's Compose project, the one with its `.env` (for `prod`, e.g. `/opt/harvest/prod`).
2. Run the recovery with the administrator's e-mail:

   ```sh
   docker compose run --rm --no-deps api --recover-admin=admin@example.com
   ```

   `run` starts a one-off API container next to the running one, against the same database. It starts without a web server, sets the temporary password and exits. `--rm` deletes the container and its output afterwards. `--no-deps` leaves the running database as it is.
3. Copy the temporary password from the output and give it to the administrator in person or by phone, not in the same channel as the e-mail.
4. Restart the API:

   ```sh
   docker compose restart api
   ```

   Sessions and blocked logins (after 5 wrong passwords) live in the memory of the running API, which the one-off command cannot reach. The restart logs out every user, including a session on a lost device, and lifts any block. No data is lost: every user has to log in again, nothing else changes.
5. The administrator logs in with the temporary password and must choose their own before they can do anything else (US-AU-03). The temporary password then stops working.

What the command changes:

- Only the named user's password, which becomes temporary. Their name, roles, organisation and all other data stay as they are.
- If the organisation has no active administrator at all (e.g. two administrators deactivated or demoted each other at the same moment), the named user is also made active and given the `ADMIN` role, so the farm can get back in. The output says so.

What it refuses, with a message and exit code 1, changing nothing:

- An e-mail that no user has.
- A user who is not an active administrator while the organisation has one. That administrator should reset the password in the app instead.

The e-mail is only read from the command line. A `RECOVER_ADMIN` variable in `.env` does nothing, so the procedure cannot be left switched on by mistake.

Locally, the same works against the development stack (`docker compose -f infra/docker-compose.yml --env-file infra/.env run --rm --no-deps api --recover-admin=...`) and the verification stack (`docker compose -p harvest-verify -f infra/docker-compose.verify.yml run --rm --no-deps api --recover-admin=verify-admin@example.com`), each followed by `restart api` with the same options.

## Import the farm's spreadsheet

The farm's harvest record for a year can be imported once, so the app starts with the year's crops, categories, customers, default prices and weighings (US-IM-01). It runs on the server as a one-off command, like the password recovery. The spreadsheet and its settings file hold the farm's own data: keep them outside the repository and outside the Compose project folder, and mount them only on the command line.

The settings file is a JSON file next to the spreadsheet:

```json
{
  "file": "harvest-record.xlsx",
  "customerSheets": { "Nord": "Restaurant A", "Syd": "Restaurant B" },
  "expected": {
    "weighings": 0, "weighingsWithoutPrice": 0, "gramsWithoutPrice": 0, "crops": 0, "categories": 0,
    "customers": {
      "Restaurant A": { "grams": 0, "krUnrounded": "0.00", "krRoundedPerWeighing": "0.00" },
      "Restaurant B": { "grams": 0, "krUnrounded": "0.00", "krRoundedPerWeighing": "0.00" }
    },
    "total": { "grams": 0, "krUnrounded": "0.00", "krRoundedPerWeighing": "0.00" }
  }
}
```

- `customerSheets` gives the customer of each week sheet by the end of its name, e.g. "Uge 12 Nord" is Restaurant A. Customers that exist are reused, regardless of letter case. Others are created as invoiced customers.
- `expected` holds the control figures, worked out from the week sheets' day cells. The counts are compared with what is read from the sheet, and the grams and kr. with the imported weighings in the database, each weighing rounded to øre (`krRoundedPerWeighing`, BR-06). The difference to `krUnrounded` is shown for information.

Run it like this:

1. Copy the spreadsheet and the settings file to a folder on the server, e.g. `~/import`, readable by the container's user (uid 1001): `chmod 644 ~/import/*`.
2. In the folder of the environment's Compose project, make a dry run as one of the farm's administrators. The year is the ISO year of week sheets whose name has no year:

   ```sh
   docker compose run --rm --no-deps -v ~/import:/import:ro api \
     --import-spreadsheet=/import/import.json --import-as=admin@example.com --import-year=2026
   ```

   The dry run imports everything in a transaction and rolls it back, so it saves nothing. The output shows what was read, created and reused, the weeks where the customers had different prices and the default price chosen, and every control figure with `[OK ]` or `[ERR]`.
3. If everything is `[OK ]`, run the same command with `--import-commit` added. The import is saved only if every figure matches again. Otherwise nothing is saved, and the command exits with code 1.
4. Delete the files from the server.

How the sheet is read:

- Week sheets are named "Uge <week> [<year>] <ending>". Other sheets, such as the year overview, are left out and listed.
- Columns are found from the header row (the first row with "mandag"), so inserted columns and rows are read correctly. The crop names are in the leftmost column with text before the days, "Pr. Kg." is the price and "Afgrøde" after the days is the row's total. Rows end at "Omsætning".
- A crop name is split at the first comma into name and variety ("Kale, Red Russian").
- Each day cell with a weight becomes a weighing with the price typed on its row for the week. A row without a price, or with 0, gives weighings marked "Mangler pris".
- The default prices are derived per crop: weeks in a row with the same price are one period from Monday of the first week. When the customers had different prices in a week, the default price is the price that covers the most grams that week, then the previous week's price, then the lowest. The weighings keep their own price either way. A crop that already has prices in the app keeps them.
- Values the sheet's own totals leave out, such as a weight on a category row, are listed and not imported. Text in a number cell, grams with decimals, negative values, prices with more than two decimals and a crop twice in one sheet stop the import before anything is saved, with the cells listed.

Running it again creates no duplicates: what was imported before is found and counted as already there. If a cell imported before has another weight or price in the sheet now, the run stops, lists the cells and saves nothing. The command refuses an e-mail that is not an active administrator who has chosen their own password.

Locally, the same works against the verification stack: `docker compose -p harvest-verify -f infra/docker-compose.verify.yml run --rm --no-deps -v <folder>:/import:ro api --import-spreadsheet=/import/import.json ...`.
