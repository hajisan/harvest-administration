# infra

Docker Compose files for local development and browser checks. Deployment to `stage` and `prod` (ADR-0008) comes later, and its notes will be added here (#68).

| File | What |
| --- | --- |
| `docker-compose.yml` | Local development stack. See "Run everything locally" in the root `README.md`. |
| `docker-compose.verify.yml` | Verification stack for browser checks, with fictional data. See the root `README.md`. |
| `.env.example` | The variables the development stack reads from `infra/.env`, without values. |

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
