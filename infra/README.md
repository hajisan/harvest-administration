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
