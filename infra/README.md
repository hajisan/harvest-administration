# infra

Docker Compose files for local development, for browser checks, and for `stage` and `prod` on the server (ADR-0008). Terraform creates the server, Ansible sets it up, and GitHub Actions deploys to it. Backups are made every night and before each deploy to `prod`.

**Something is wrong in `prod`?** See [Go back to an earlier version](#go-back-to-an-earlier-version). **Data is lost or wrong?** See [Restore an environment](#restore-an-environment).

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
| `terraform/` | The server, its firewall and the operator's SSH key at Hetzner. |
| `ansible/` | What is on the server: users, SSH, firewall, updates, Docker, the proxy and the environments' files. |
| `ansible/check.sh` | Runs the playbook twice against a throwaway container, tries what the keys can do, makes, breaks, fetches and restores backups, and takes a version to `stage` and `prod` and back with the workflows' own scripts. Also runs in CI. |
| `backup/fetch-backups.sh`, `backup/*.plist` | Fetches the backups to your Mac every hour, and warns when they are too old. |
| `backup/try-backup.sh` | Tries on your own machine whether a backup can be restored, without touching anything. |

## Set up the server

You run these steps in your own terminal. The Hetzner token and the private keys stay with you: never put them in the repository, in a chat or in GitHub, except the two deploy keys, which become GitHub secrets.

You need Terraform 1.14 or newer, [uv](https://docs.astral.sh/uv/) and `jq`. Keep the files about the real server in a folder outside the repository:

```sh
export SERVER_DIR=~/path/outside/the/repository
mkdir -p "$SERVER_DIR" && chmod 700 "$SERVER_DIR"
```

### 1. Make the SSH keys

```sh
ssh-keygen -t ed25519 -C harvest-ops -f ~/.ssh/harvest-ops                    # yours: choose a passphrase
ssh-keygen -t ed25519 -C harvest-deploy-stage -N '' -f ~/.ssh/harvest-deploy-stage
ssh-keygen -t ed25519 -C harvest-deploy-prod -N '' -f ~/.ssh/harvest-deploy-prod
ssh-keygen -t ed25519 -C harvest-backup -N '' -f ~/.ssh/harvest-backup         # your Mac fetches backups with it
ssh-add ~/.ssh/harvest-ops                                                    # so Ansible can use it
```

The backups need a key pair of their own, which is not for SSH: see [The key of the backups](#the-key-of-the-backups).

### 2. Create the server

Make an API token with read and write access in the Hetzner project (Security → API tokens), and write the variables of the server:

```sh
read -rs HCLOUD_TOKEN && export HCLOUD_TOKEN      # paste the token and press Enter, nothing is shown
cat >"$SERVER_DIR/server.tfvars" <<'VARS'
server_type         = "cx33"
location            = "hel1"
ssh_public_key_file = "~/.ssh/harvest-ops.pub"
VARS
cd infra/terraform
terraform init -backend-config="path=$SERVER_DIR/terraform.tfstate"
```

**If the key `harvest-ops` is already at Hetzner**, import it first, both when Terraform creates the server and when you import one. A key can only be there once, so `apply` fails without this:

```sh
hetzner() { curl -sS -H @- "https://api.hetzner.cloud/v1/$1" <<<"Authorization: Bearer $HCLOUD_TOKEN"; }
hetzner ssh_keys | jq -r '.ssh_keys[] | "\(.id) \(.name)"'

terraform import -var-file="$SERVER_DIR/server.tfvars" hcloud_ssh_key.ops <id of the key>
```

It must be the same key as the file in `ssh_public_key_file`. If it is another one, `plan` stops and says so. A key that is not at Hetzner is added by Terraform.

**With Terraform:** run `terraform plan -var-file="$SERVER_DIR/server.tfvars"`. It must say `2 to add, 0 to change, 0 to destroy` (the server and the firewall) if you imported the key, and otherwise `3 to add`. Then run `terraform apply -var-file="$SERVER_DIR/server.tfvars"`. For a CPX22 in Helsinki, change `server_type` to `"cpx22"` and nothing else.

**If you create it in the Hetzner console** (e.g. because the type is only in stock for a short time), choose exactly this, and import it afterwards:

| In the console | Choose |
| --- | --- |
| Location | Helsinki, Nuremberg or Falkenstein. Write the same in `location`: `hel1`, `nbg1` or `fsn1` |
| Image | Ubuntu 26.04 |
| Type | CX33. Write the same in `server_type` |
| Networking | Public IPv4 and public IPv6, both on. No private network |
| SSH keys | Select `harvest-ops` and nothing else. If it is not there, add the content of `~/.ssh/harvest-ops.pub` with that name |
| Volumes, firewalls, placement groups, labels, cloud config | Nothing. Terraform adds the firewall |
| Backups | On |
| Name | `harvest` |

The SSH key cannot be added to the server afterwards in the console. Without it Hetzner sends a root password by e-mail: then delete the server and start again.

Import the key as above, if you have not already, and then the server:

```sh
hetzner servers | jq -r '.servers[]  | "\(.id) \(.name) \(.server_type.name) \(.location.name)"'

terraform import -var-file="$SERVER_DIR/server.tfvars" hcloud_server.server <id of the server>
terraform plan   -var-file="$SERVER_DIR/server.tfvars"
```

The plan must say **`1 to add, 1 to change, 0 to destroy`**: the firewall is new, and the server gets the firewall and the protection against deletion. Then run `terraform apply` with the same `-var-file`. A new `plan` says `No changes`.

If the plan wants to destroy or replace anything, or says `Instance cannot be destroyed`, **do not apply it, and do not remove the protection in `main.tf`**. `location` does not match the server. If it wants to change `server_type`, correct the variable, or the server is turned off and rescaled.

An existing server can change type (`server_type`), which turns it off for some minutes. It cannot change location: that takes a new server.

### 3. Check who you are talking to

The server makes its own host key the first time it starts. Compare it once, so nobody can pose as the server later:

1. Open the server in the Hetzner console and start its terminal (`>_`). The fingerprints are printed on the screen the first time it starts, between `BEGIN SSH HOST KEY FINGERPRINTS` and `END`. If they are gone, log in there as described under "If you are locked out", and run `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`.
2. Run `ssh root@<ipv4>`. SSH shows an ED25519 fingerprint and asks. Answer `yes` only if it is the same, and log out again.

Ansible refuses a server whose key is not known.

### 4. Point the domain at it

Create A records for `app.<domain>` and `stage.<domain>` with the IPv4 address, and AAAA records with the IPv6 address (`terraform output`). Wait until `dig +short app.<domain>` shows it. The proxy asks for certificates when it starts, and Let's Encrypt limits how often it may fail.

### 5. Run Ansible

```sh
cd ../ansible                                                                # from infra/terraform, where step 2 ended
cp inventory.example.yml "$SERVER_DIR/inventory.yml"                         # then fill it in
uv run ansible-galaxy collection install -r requirements.yml
uv run ansible-playbook -i "$SERVER_DIR/inventory.yml" -u root site.yml      # only the first time
uv run ansible-playbook -i "$SERVER_DIR/inventory.yml" site.yml              # from now on, as ops
```

**Keep another terminal open with an SSH connection to the server every time you run Ansible**: `ssh root@<ipv4>` the first time, and `ssh ops@<ipv4>` from then on. An open connection stays open when the SSH settings change, so you can repair them from there. Close it when `ssh ops@<ipv4> sudo -n whoami` prints `root` in a new terminal. The second run must end with `changed=0`.

The SSH settings are checked with `sshd -t` before they are put in place and again before SSH reads them. If `ops` cannot log in with them afterwards, Ansible removes them.

After a change in `infra/`, run it again. `--tags stage` updates only the files of `stage`, so a change can be tried there first, then `--tags prod`. `--tags proxy` updates the proxy, which both environments share.

The Ansible collections in `requirements.yml` come from GitHub, so nothing depends on Ansible Galaxy being up. **Dependabot does not update them, so do it by hand.** Look at the releases of each repository in the file now and then, and to update one:

1. Find the commit of the release: `git ls-remote --tags https://github.com/ansible-collections/<collection>.git '<version>*'`. Use the line that ends in `^{}` if there is one.
2. Put it in `version`, and the version number in the comment after it.
3. Look at `dependencies` in the collection's `galaxy.yml`. Everything there must be in the file too.
4. Run the `ansible-galaxy` command above and `infra/ansible/check.sh`.

### 6. Check the server

This can only be checked on the real server:

- [ ] `ssh root@<ipv4>` is refused, and `ssh ops@<ipv4> sudo -n whoami` prints `root`.
- [ ] Hetzner's firewall covers Docker. On the server, run `sudo docker run --rm -p 8099:80 caddy:2-alpine`, which opens a port past ufw. From your own machine, `nc -vz -w 5 <ipv4> 8099` must time out, also with the IPv6 address. Stop the container again.
- [ ] `swapon --show` lists `/swapfile` with 2G, also after `sudo reboot`.
- [ ] After the reboot, `sudo docker ps` shows the proxy.
- [ ] `systemctl list-timers apt-daily-upgrade.timer` shows 04:00.
- [ ] `https://stage.<domain>` has a valid certificate. It answers 502 until the first deploy.
- [ ] `sudo stat -c '%a %U %n' /opt/harvest/*/.env` shows `600 root` three times.

## Users on the server

| User | uid | Used by | Can |
| --- | --- | --- | --- |
| `ops` | 2000 | You, with your key | Everything, through `sudo` |
| `deploy` | 2001 | GitHub Actions, with one key per environment | Start one script for its own environment |
| `harvest-backup` | 2002 | Your Mac, with a key of its own | List and fetch the encrypted backups over SFTP. No shell, no `sudo`, and it cannot write, delete or see anything else |
| `root` | 0 | Nobody over SSH | Only in Hetzner's console |

The ids are fixed and are not 1001, which the API and web containers use.

### What the deploy user can do

A deploy key starts `sudo -n /usr/local/sbin/harvest-deploy stage` (or `prod`), whatever the client asks for. The version is read from standard input:

```sh
echo "<version> <sha256 of infra/deploy/compose.yml>" | ssh -T deploy@<server>
```

The script checks the format of the version, that `compose.yml` on the server is the one that belongs to it, and that the images can be fetched. In `prod` it then makes a backup, and stops if that fails. Only then does it change `APP_VERSION` and start the containers. If they do not become healthy it fails. If they do, it writes the version and the one before it to `.working-versions`, and removes the app's older images. It finishes also if the connection to GitHub is lost. Its output is public on GitHub, so Docker's messages go to `/var/log/harvest/deploy-<environment>.log` on the server instead. The logs are rotated every month, or when they reach 1 MB, and the last 12 are kept.

The user gets no shell or terminal, and cannot forward ports or copy files. It is not in the group `docker`, which is the same as being root. It cannot read `.env` or the logs, or change its keys, the script or the rules for `sudo`.

**If a deploy key is stolen**, the thief can start any version of the app that is already in our registry, in that one environment: go back to an old version, or restart it again and again, which logs everyone out. They cannot run anything else, read data or reach the other environment. Make a new key, run Ansible with `--tags deploy`, and replace the secret in GitHub. The old key stops working when Ansible is done.

**If your own key (`harvest-ops`) is stolen**, the thief has the whole server. That is why it has a passphrase.

## Updates

Security updates for Ubuntu are installed at 04.00. The server restarts at 04.30, Danish time, only if one of them needs it. The containers start again by themselves, and everyone has to log in again. The backups are made at 01.30, so they are done by then.

Docker is not updated by itself, because it restarts every container. Do it when nobody uses the app:

```sh
uv run ansible-playbook -i "$SERVER_DIR/inventory.yml" site.yml --tags docker -e docker_upgrade=true
```

## If you are locked out

Ansible opens port 22 before it turns on the firewall, and checks that `ops` can log in and use `sudo` before it closes SSH for root. If the new SSH settings do not work, it removes them again. If you still cannot get in:

1. Open the server in the Hetzner console, and choose Rescue → Reset root password. It shows a new password once.
2. Start the terminal (`>_`) and log in as `root` with it. This is the server's own screen and not SSH, so neither the firewalls nor the SSH settings stop it. The keyboard layout may be American.
3. Repair it:

   ```sh
   ufw allow 22/tcp                               # if the firewall is the problem
   rm /etc/ssh/sshd_config.d/10-harvest.conf      # if the SSH settings are: root can use its key again
   sshd -t && systemctl reload ssh
   ```

4. Run Ansible again, with `-u root` if you removed the settings. Then remove the password: `passwd -l root`.

If the password cannot be reset, use Rescue → Enable rescue & power cycle. It starts a small system from which the server's disk can be mounted and repaired.

## Deploy from GitHub

| Workflow | Starts when | What it does |
| --- | --- | --- |
| `Deploy stage` | A pull request is merged to `stage` | Runs all of CI, builds the images and pushes them, deploys, and marks them as tried in stage |
| `Deploy prod` | A pull request is merged to `prod` | Runs all of CI, finds the images that were tried in stage, waits for your approval, and deploys. It builds nothing |
| `Go back to a version` | You start it, from the branch `stage` or `prod` | Deploys images that ran there before. `prod` waits for your approval |

If a step fails, the ones after it do not run. Each environment has one run at a time, and a run is never stopped by a new one. Only one can wait: a newer one takes its place.

A version is named after the release and the content, e.g. `0.5.0-0123456789ab`. The second part is git's hash of all the files (the tree). A merge commit from `stage` to `prod` has the same files, so it gets the same name and finds the same images. A name is never overwritten, and `prod` refuses images that are not exactly the ones that were tried.

### Set up GitHub

Once, by hand, in this order. Nothing is deployed before the last pull request in "The first deploy to stage".

1. **Merge commits.** Settings → General → Pull Requests: turn on "Allow merge commits", and keep "Allow squash merging".
2. **The ruleset `main`** (Settings → Rules → Rulesets). Under "Require a pull request before merging", set the allowed merge methods to **Squash** only.
3. **The ruleset `stage and prod`:**
   - Allowed merge methods: **Merge** only. With squash, `prod` and `stage` would lose their common history, and every later pull request would have conflicts.
   - Turn on "Require status checks to pass", and add `CI result`.
   - Leave **"Require branches to be up to date before merging" off**. `stage` has merge commits that `main` does not have, so GitHub would otherwise want `stage` merged back into `main` before every promotion.
   - Tick "Do not require status checks on creation".
   - Keep "Restrict deletions" on. Merged branches are deleted automatically in this repository, and this is what keeps `stage` when it is merged to `prod`.
4. **The environments** (Settings → Environments → New environment). They must exist before the first deploy, because GitHub otherwise creates them without any protection.

   | | `stage` | `prod` |
   | --- | --- | --- |
   | Required reviewers | Off | On: yourself |
   | Prevent self-review | - | **Off.** You are the only one here, and could not approve your own deploys |
   | Allow administrators to bypass configured protection rules | Off | Off |
   | Deployment branches and tags | Selected branches: `stage` and nothing else | Selected branches: `prod` and nothing else |

5. **The secrets**, as *environment* secrets, never as repository secrets. The same three names in both environments, and only the key is different:

   ```sh
   server=<ipv4>
   for environment in stage prod; do
     gh secret set DEPLOY_SSH_KEY --env "$environment" <~/.ssh/harvest-deploy-"$environment"
     gh secret set DEPLOY_HOST --env "$environment" --body "$server"
     ssh-keygen -F "$server" | awk '$2 == "ssh-ed25519" { print $2, $3 }' | gh secret set DEPLOY_HOST_KEY --env "$environment"
   done
   ```

   The host key comes from your own `known_hosts`, where you compared it in "Check who you are talking to". Never use `ssh-keyscan`: it accepts any server that answers. A new server has a new key, and deploys are refused until the secret is replaced.
6. **The branches.** Make both from the tag `v0.4.0`. It is older than the deploy workflows, so nothing starts:

   ```sh
   git fetch --tags
   git push origin 'v0.4.0^{commit}:refs/heads/stage' 'v0.4.0^{commit}:refs/heads/prod'
   ```

   If GitHub refuses because of the ruleset, set `stage and prod` to Disabled, push, and set it to Active again.

7. **The images must be public**, so the server can fetch them without a password. They hold the same as this public repository. GitHub makes them private the first time, so this can only be done after the first build: your profile → Packages → `harvest-administration-api` → Package settings → Change visibility → Public, and the same for `harvest-administration-web`. A public package cannot be made private again.

### Who can start a deploy, and who can read the secrets

- A deploy starts only from a push to `stage` or `prod`, which takes a merged pull request, or when somebody with write access starts "Go back to a version".
- `DEPLOY_SSH_KEY`, `DEPLOY_HOST` and `DEPLOY_HOST_KEY` can only be read by the job `Deploy`, in a run from the environment's own branch, and in `prod` only after the approval. A pull request runs from another ref, so neither it nor a fork gets them, also if it changes the workflow.
- Only the jobs that build and mark images can write to the registry. No job can write to the repository.
- CI has no secrets, also when a deploy runs it.

### From main to prod

1. **Merge the release pull request** from release-please, now and not before. It sets the version and makes the tag, so what you deploy has its own number. Between deploys it stays open and collects changes.
2. **Has `infra/deploy/compose.yml` changed since the last deploy?** Then the deploy stops and asks for it, and what ran before still runs. In a checkout of `stage`, run Ansible with `--tags stage`, and choose "Re-run failed jobs".
3. **Open a pull request from `main` to `stage`**, wait for `CI result`, and choose "Create a merge commit". Follow `Deploy stage` under Actions.
4. **Try it** on `https://stage.<domain>`.
5. **Open a pull request from `stage` to `prod`** and merge it the same way. If step 2 applied, run Ansible with `--tags prod`.
6. **Approve it.** `Deploy prod` waits when CI is green: open the run → Review deployments → `prod` → Approve and deploy. Everybody has to log in again, so choose a time when nobody is weighing.

Never merge `stage` or `prod` back into `main`.

**An urgent fix** also goes through `stage`, because `prod` only takes images that were tried there: make `hotfix/<issue>-...` from `prod`, open a pull request to `stage`, try it, and open one from `stage` to `prod`. Then bring the fix to `main` with a pull request of its own. If `stage` has something that is not ready for `prod`, it comes along, so look at the pull request to `prod` before you merge it.

### Maven and the libraries in the build

The API's image needs Maven and its libraries from Maven Central, which sometimes refuses GitHub's machines. So CI keeps what was fetched in GitHub's cache, and the build only asks for what is missing. The checksum of Maven is checked every time, and the image is built offline afterwards, so a missing download stops the build.

- **What is in it:** `maven.zip` and the folder `repository/`, and nothing else. The build stops if the folder has anything else, e.g. a `settings.xml` with passwords.
- **Who saves it:** only CI on `main`. `Deploy stage` and pull requests only read it. GitHub keeps what a pull request saves apart, so it cannot reach an image for `stage` or `prod`, also if the pull request changes the workflow.
- **When it is renewed:** when `pom.xml` or `maven-wrapper.properties` changes, which each release does. The one before is the starting point, so only what is new is fetched.
- **How much it takes:** about 300 MB each, of the 10 GB the repository has. GitHub deletes one that has not been used for 7 days, and the oldest when there is no more room. Then everything is fetched from Maven Central again, as without a cache.

See them, and delete them all, e.g. if something in them is broken. The next change of the API or the images on `main` makes a new one:

```sh
gh cache list --key maven-downloads-
gh cache list --key maven-downloads- --json id --jq '.[].id' | xargs -n 1 gh cache delete
```

**If the build stops with "could not be fetched"**, the status code is right above it. `429` and `403` mean that Maven Central refuses the machine: choose "Re-run failed jobs", which usually gives another one. `000` means that there was no answer at all.

On your own machine nothing is needed. To build without Maven Central there too, fill a folder once and point at it:

```sh
docker build --target maven-downloads --output ~/.cache/harvest-maven apps/api
MAVEN_DOWNLOADS=~/.cache/harvest-maven infra/deploy/check.sh
```

### Go back to an earlier version

> **First stop what is in the way.** If a `Deploy prod` is running or waits for approval, going back waits behind it. Open it under Actions and choose Review deployments → **Reject**, or Cancel workflow if it has not come that far. Do not cancel it while the job `Deploy` runs: that takes at most a few minutes.

1. Find the version. The summary of the last deploy says "Version to go back to". The server keeps it, so it starts quickly.
2. Actions → "Go back to a version" → Run workflow. Choose the branch `prod` (or `stage`), and write the version.
3. In `prod`, approve it.

Only the images change. The database and `compose.yml` stay as they are, and nothing that was registered is lost. The branch still has the newer version, so the next merge deploys it again: make sure the error is fixed first.

**If it stops with "The backup of prod failed"**, see [When the backup fails](#when-the-backup-fails). There is no way around it, because the backup is what makes a deploy safe.

**When it is not possible.** The database is never rolled back by a deploy. An older API starts on a newer database if the migrations in between only *added* something: a table, or a column that may be empty or has a default. It does not work if one of them

- removed or renamed a table or column the older version uses, or changed its type. The API then does not start, and the deploy fails.
- added a required column without a default, or a stricter rule. The API starts, but saving fails.
- lets the newer version save something the older one does not know, e.g. a new source or status. The API starts, but pages with it fail.

So look at the migrations between the two versions first. Use the part of each version after the dash, after a `git fetch`:

```sh
git diff <old> <new> -- apps/api/src/main/resources/db/migration
```

If it is not possible, fix the error in a new version instead. If the data itself is damaged, the backup from right before the deploy has `-deploy` in its name: see [Restore an environment](#restore-an-environment).

**If the deploy failed because of a migration**, look at the migrations first there too. The one that failed changed nothing, but Flyway runs them one at a time, so those before it in the same deploy may already be done.

To keep the way open, a release should only add. What is no longer used is removed in a later one.

`infra/deploy/check.sh` tries both: an API on a database with a newer migration, and one where a column it uses is gone.

### The first deploy to stage

Before:

- [ ] "Set up the server" is done, also its list under "Check the server", and Ansible has run from a checkout with the deploy workflows.
- [ ] Steps 1 to 6 of "Set up GitHub" are done. `gh secret list --env stage` and `--env prod` show the three names each, and `gh secret list` shows none of them.
- [ ] The four `BOOTSTRAP_*` variables are filled in in `/opt/harvest/stage/.env`: step 1 of "Create the first administrator". The deploy does step 2.

Deploy:

- [ ] Merge the release pull request, and then a pull request from `main` to `stage` with "Create a merge commit".
- [ ] `Deploy stage` builds the images, and `Deploy` then **fails** with "The images could not be fetched", because they are private. Make both public (step 7), and choose "Re-run failed jobs".
- [ ] All jobs are green, and the summary of `Deploy` shows the version. The log shows `***` instead of the address and the keys.

Check:

- [ ] `https://stage.<domain>` opens on a phone, and the first administrator can log in and choose a password. Then do steps 4 and 5 of "Create the first administrator".
- [ ] `sudo cat /opt/harvest/stage/.working-versions` shows the version, and `sudo docker ps` shows `harvest-stage` with three healthy containers and nothing from `harvest-prod`.
- [ ] The API sees your own IP address: see "The API must never have an open port".
- [ ] `sudo docker stats --no-stream` shows memory well below the limits.
- [ ] Under Actions, start "Go back to a version" from `main`: it must fail with "Choose the branch stage or prod".
- [ ] After the second deploy to `stage`: go back to the first version, and deploy the second again with "Go back to a version".
- [ ] The first `Deploy prod` stops and waits for you before the job `Deploy` starts.

Old images are removed from the server after each deploy that works, except what `stage` and `prod` run and the version before it in each. Old versions of PostgreSQL and Caddy are not: remove them with `docker image prune -a` only when both environments run what they should, because it also removes the versions to go back to. GitHub keeps every version.

## Backup

```
server                                        your Mac                      SSD
pg_dump -> check -> age -> encrypted file --> fetched every hour, kept --> copied by you,
every night at 01.30, and before each         for 30 days                  kept for 90 days
deploy to prod, kept for 14 days
```

- **What:** the whole database of `stage` and of `prod`, each in its own file. Not `.env`: it has nothing that cannot be made again.
- **Encrypted on the server**, with a public key. Nothing unencrypted is written to the disk, and the server cannot open its own backups.
- **Checked before it counts:** the whole dump is read once more. Until everything has succeeded, the file ends in `.partial`.
- **Named** after the environment, the time in UTC, the version of the app and why it was made: `prod-20270103T003000Z-0.5.0-0123456789ab-nightly.dump.age`. `unknown` instead of a version means that none was in `.env`.
- **Old ones are removed** only after a new one has succeeded, and never the newest. Those from before a deploy count like the others.
- An environment that is not deployed is skipped. If it has backups but no database, that is an error.
- **Hetzner's own backup** of the whole server is an extra. It is not encrypted with your key, and disappears with the Hetzner account.

The backups hold names and e-mail addresses. That is why they are removed again everywhere, also on the Mac and the SSD.

### Who can open a backup

Only somebody with the private key. It is in your password manager, and never on the server, in GitHub, in this repository or in a chat. A stolen Mac, SSD or SSH key gives files that cannot be opened. But root on the server and Hetzner can read the database itself: the encryption protects the copies, not the server.

**If the private key is lost, no backup made with it can ever be opened.** Keep a second copy on paper in a safe place. If it happens anyway, make a new key right away, so tonight's backup can be used.

**If the private key is stolen**, make a new key too, and delete the backups made with the old one when there are new ones you have tried.

### The key of the backups

On your Mac:

1. `brew install age`
2. `age-keygen -pq=false`. The option matters: without it the key is of a newer kind, `age1pq1...`, which the server's version of age cannot use. It prints a public key, `age1...`, and a private one, `AGE-SECRET-KEY-...`, and saves nothing.
3. Put **the private key in your password manager** and clear the terminal, also its history on the screen (Cmd+K).
4. Put **the public key** in `backup_public_key` in `$SERVER_DIR/inventory.yml`, and the path of the SSH key's `.pub` file in `backup_ssh_public_key_file`.
5. Run Ansible: the whole playbook the first time, because the SSH settings change too, and `--tags backup` when only the key does.

After a change of key, keep the old private key until the last backup made with it is gone: 90 days, with the SSD.

### Fetch the backups to your Mac

The files are in `~/harvest-backup`, and the script too. It must not be on the Desktop or in Documents, where macOS does not let a background job in. That is also why the script is copied out of the repository: copy it again when it has changed.

Run this from the root of the repository, with the server's address in the first line:

```sh
server=<ipv4>
mkdir -p ~/harvest-backup && chmod 700 ~/harvest-backup
cp infra/backup/fetch-backups.sh ~/harvest-backup/
echo "$server" >~/harvest-backup/server
ssh-keygen -F "$server" | awk '$2 == "ssh-ed25519" { print "harvest", $2, $3 }' >~/harvest-backup/known_hosts
cat ~/harvest-backup/known_hosts                 # must be one line that starts with "harvest ssh-ed25519"
tmutil addexclusion ~/harvest-backup             # or Time Machine keeps the files for longer than 30 days
```

The host key comes from your own `known_hosts`, where you compared it in "Check who you are talking to". The script refuses a server with another key and never learns a new one. A new server therefore means making this file again.

Then try the notification, and fetch once by hand:

```sh
~/harvest-backup/fetch-backups.sh --test-notification
~/harvest-backup/fetch-backups.sh; tail ~/harvest-backup/fetch.log
```

And start it by itself, now, at every login and every hour:

```sh
sed "s|HOME_FOLDER|$HOME|" infra/backup/dk.harvestadmin.fetch-backups.plist >~/Library/LaunchAgents/dk.harvestadmin.fetch-backups.plist
launchctl bootstrap "gui/$(id -u)" ~/Library/LaunchAgents/dk.harvestadmin.fetch-backups.plist
```

To stop it: `launchctl bootout "gui/$(id -u)/dk.harvestadmin.fetch-backups"`.

It shows a notification, at most once a day for the same problem, when

- the newest backup of an environment is more than 2 days old, whatever the reason. A Mac that is offline for an hour says nothing.
- the last backup failed on the server. The server writes how it went in a small file, `status`, without any data.
- there is no backup of an environment that is deployed.

### Copy them to the SSD

Once a month, with the SSD connected:

```sh
ssd=/Volumes/<name>/harvest-backup
mkdir -p "$ssd" && cp -pRn ~/harvest-backup/stage ~/harvest-backup/prod "$ssd"/
find "$ssd" -name '*.dump.age' -mtime +90 -print             # look at the list
find "$ssd" -name '*.dump.age' -mtime +90 -delete            # and then remove them
```

Then try the newest one from `prod`, as below. Copy before you delete, so the SSD is never empty.

### Try a backup without touching anything

Do this when the backup is new, once a month, and always before you restore. Docker must run on your Mac.

```sh
infra/backup/try-backup.sh ~/harvest-backup/prod/<file>
```

Paste the private key when it asks. It is not shown and not saved. The script restores the backup in a throwaway PostgreSQL without a network and with its data in memory, shows the newest migration and the number of rows in the most important tables, and removes it all again. Compare the numbers with what you expect: a backup of an empty database is also a backup that can be restored.

### Restore an environment

> **What was registered after the backup disappears from the app.** Look at the time in the name of the file, which is in UTC. A weighing that is still waiting on a phone without a connection is sent afterwards. A user who was deleted after the backup is there again: delete them once more. Passwords are the ones from the time of the backup. Everyone has to log in again.

1. **Choose a file and try it**, as above.
2. **Choose the version.** The app's version is in the name of the file. That one fits, and so does a newer one, which runs the migrations that are missing when it starts. An older one may not start. If the running version is older than the backup's, or it is the running version that damaged the data, first use "Go back to a version" or deploy a new one.
3. **Open the backup on your Mac and send it straight in.** The private key and the opened data are never written to a disk, and the key never leaves your Mac:

   ```sh
   read -rs private_key        # paste the key and press Enter, nothing is shown
   printf '%s\n' "$private_key" | age -d -i - ~/harvest-backup/prod/<file> | ssh -T ops@<ipv4> sudo -n harvest-restore prod
   unset private_key
   ```

   The backup is read into a new database next to the one in use. If the key is wrong or the connection is lost, nothing is changed. When all of it is there, the API stops, the databases change places, and the API starts again. The app is away for as long as after a deploy.
4. **Check it** in the app: log in, and look at the latest weighings.
5. **If it was the wrong backup**, change back: `ssh ops@<ipv4> sudo -n harvest-restore prod undo`. What was registered in the meantime is in the other database. Running it again changes back once more.
6. **Delete the database from before.** It is kept on the server as `<name>_before_restore`, holds personal data, and is not in the backups. Delete it when step 4 is done and nobody misses anything from it, and **at the latest after 14 days**, like the backups:

   ```sh
   ssh ops@<ipv4> sudo -n harvest-restore prod delete-old
   ```

   This cannot be undone. The next restore refuses to start while it is there, so it cannot be overwritten by mistake.

If the data was damaged some time ago, everything registered since then is lost too. Try the newest backup from before the error first, and consider correcting the data in the app instead.

### Build a new server from a backup

You need the private key, the newest backup from your Mac or SSD, and the folder `$SERVER_DIR`. Nothing from the old server: Ansible makes new passwords for the databases, and the backup does not depend on them.

1. Follow [Set up the server](#set-up-the-server) from "2. Create the server" to "6. Check the server". `terraform plan` must not destroy anything. The keys can be the same. The new server has a new address and a new host key.
2. Restore `prod` before anything is deployed: [Restore an environment](#restore-an-environment), step 1 and 3. It starts the database alone, and ends with "No API is there yet". Do not fill in `BOOTSTRAP_*`: the users come from the backup.
3. In GitHub, replace the secrets `DEPLOY_HOST` and `DEPLOY_HOST_KEY` in both environments: step 5 of "Set up GitHub".
4. Actions → "Go back to a version", from the branch `prod`, with the version in the name of the backup. If the server says that `compose.yml` is not the one in this version, run Ansible for `prod` from a checkout of the branch `prod` first.
5. Log in and check the data. Do the same with `stage`, or start it again without data.
6. Make `~/harvest-backup/server` and `known_hosts` again, and make a backup by hand: `ssh ops@<ipv4> sudo systemctl start harvest-backup@prod`.

### When the backup fails

The Mac shows a notification, or a deploy to `prod` stops. On the server:

```sh
sudo tail /var/log/harvest/backup-prod.log       # what went wrong
df -h /                                          # is the disk full?
sudo docker ps --filter name=harvest-prod-db     # does the database run?
sudo systemctl start harvest-backup@prod         # try again. No output means that it worked
systemctl list-timers 'harvest-backup@*'         # when the next one is
```

- **The disk is full:** find what uses it with `sudo du -xh / | sort -h | tail -20`. Never delete the newest backups.
- **The database is not running:** `sudo sh -c 'cd /opt/harvest/prod && docker compose up -d --wait db'`.
- **"has backups, but its database is gone":** the volume is deleted. Restore it. If the environment was removed on purpose, move its files out of `/var/backups/harvest/<environment>` when you no longer need them.
- **The public key is missing:** run Ansible with `--tags backup`.

If a backup or a deploy is already running, the other one waits for it: a deploy up to 2 minutes, the nightly backup up to 10.

### Check the backup

This can only be checked on the real server and on your Mac:

- [ ] `ssh ops@<ipv4> systemctl list-timers "'harvest-backup@*'"` shows 01:30 for both.
- [ ] `ssh ops@<ipv4> sudo systemctl start harvest-backup@stage harvest-backup@prod` prints nothing, and the same with an environment that is not deployed yet.
- [ ] `ssh -i ~/.ssh/harvest-backup -o IdentitiesOnly=yes harvest-backup@<ipv4>` gives no shell.
- [ ] The notification from `--test-notification` is seen. If not, allow it: open Script Editor, run `display notification "x"`, and turn on notifications for it in System Settings → Notifications. Without this step the warnings are never seen.
- [ ] `launchctl kickstart -k "gui/$(id -u)/dk.harvestadmin.fetch-backups"`, and `~/harvest-backup/fetch.log` shows no errors.
- [ ] After a night, and after the Mac has slept: there is a file from 01.30 (00:30 in UTC in winter) in `~/harvest-backup`.
- [ ] `try-backup.sh` opens a real backup with the key **copied from the password manager**, and the numbers are right.
- [ ] A backup is restored in `stage` with "Restore an environment", and you can log in afterwards.
- [ ] At the first deploy to `prod` after it is deployed once, the log on GitHub says `Backup of prod: done.` and nothing more about it.
- [ ] The files are on the SSD, and one of them can be opened from there.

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

Both environments and the proxy can use about 3 GB together, of the server's 8 GB (CX33) or 4 GB (CPX22). The one-off commands below start a second API container, which can use up to 1 GB more while it runs, so run one at a time. A swap file of 2 GB is there for a short peak. The limits are based on a measurement on a developer's machine. Measure again with `docker stats` after the first deploy.

### The API must never have an open port

The API trusts the `X-Forwarded-*` headers, which say who called and whether it was over HTTPS. Anyone who could reach it directly could write anything in them, e.g. another address or host name. It is safe only because:

- the API has no `ports` in `deploy/compose.yml`, so only the proxy can reach it. Never add one, not even for a moment to debug. Use `docker compose exec api curl http://localhost:8080/...` on the server instead.
- the proxy replaces `X-Forwarded-For`, `-Proto` and `-Host`, and removes `X-Forwarded-Port` and `Forwarded`, before a request reaches the API.

`deploy/check.sh` fails if anything but the proxy publishes a port, or if the proxy's are not 80 and 443 on the server.

**After the first deploy, check on the server that the API sees the client's real IP address.** It could not be checked on a Mac, where Docker shows its own gateway's address instead. If the server does the same, every user looks like one address in the API. Login and the block after wrong passwords do not depend on it, because the block counts per e-mail.

### Folders on the server

Ansible creates them, and everything in them belongs to root:

```
/opt/harvest/proxy/   compose.yml, Caddyfile and .env from infra/proxy
/opt/harvest/stage/   compose.yml and .env from infra/deploy
/opt/harvest/prod/    compose.yml and .env from infra/deploy
/var/backups/harvest/ the encrypted backups, in stage/ and prod/. The user harvest-backup can read them
/etc/harvest/         the public key of the backups
```

The deploys add `.working-versions` to `stage` and `prod`: the last two versions that worked, the newest first.

Only root can read a `.env` (mode 600), so become root with `sudo -i` before you run the commands below. The files are never committed.

Ansible adds the lines that are missing in the `.env` of `stage` and `prod`, and never changes one that is there. The database password is made on the server the first time and never leaves it. Nobody needs to know it: a new server gets a new one, and a backup does not depend on it.

| Variable | Value |
| --- | --- |
| `DOMAIN` (proxy) | The domain without `app.` or `stage.`. Both names must point to the server, or Caddy cannot get certificates. |
| `ENVIRONMENT` | `stage` or `prod`. Names the project (`harvest-stage`), its network and its address in the proxy. |
| `APP_VERSION` | The version of both images. Set by the deploy. |
| `POSTGRES_DB`, `POSTGRES_USER` | Any name in lower case. |
| `POSTGRES_PASSWORD` | Made on the server by Ansible, one per environment. PostgreSQL only reads it when the database is created, so never change it in the file alone. |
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

It uses free ports, so 80 and 443 may be taken, and the projects `harvest-verify-stage`, `harvest-verify-prod` and `harvest-verify-proxy` with fictional data, so the development stack is not touched. With `DOMAIN=localhost` Caddy issues the certificates itself, so a browser warns about them. With `--keep` it prints the addresses at the end, e.g. `https://stage.localhost:<port>`.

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

1. Copy the spreadsheet and the settings file to a folder on the server as `ops`, e.g. `/home/ops/import`, readable by the container's user (uid 1001): `chmod 644 /home/ops/import/*`.
2. In the folder of the environment's Compose project, make a dry run as one of the farm's administrators. The year is the ISO year of week sheets whose name has no year:

   ```sh
   docker compose run --rm --no-deps -v /home/ops/import:/import:ro api \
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
