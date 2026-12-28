# 8. Hosting and deployment: one VM at Hetzner with Docker Compose

- Status: Accepted
- Date: 2026-12-04

## Context

The MVP needs a `stage` environment the farm can try, and a `prod` environment. Each environment runs PostgreSQL, the API and the web app. Data must stay in the EU. The budget is small, and the developer has operations experience with Docker, Ansible and AWS and wants infrastructure as code.

## Decision

- **Provider:** one virtual machine at Hetzner Cloud in an EU data centre.
- **Environments:** `stage` and `prod` run on the same VM as two separate Docker Compose projects, each with its own PostgreSQL, API and web containers, networks, volumes and secrets.
- **Reverse proxy:** Caddy in front of both environments, with automatic HTTPS. It runs in a container of its own, as a third Compose project. Planned hostnames: `app.<domain>` and `stage.<domain>`. On each host, the web app is served at `/` and `/api` is routed to the API, so the session cookie and the web app share one origin.
- **Infrastructure as code:** Terraform (Hetzner provider) creates the VM, firewall and SSH keys. Ansible installs Docker, sets up users, the firewall and automatic security updates, and starts the container with Caddy. Both live in `infra/`.
- **Delivery:** GitHub Actions builds versioned images and pushes them to GitHub Container Registry. A push to the `stage` or `prod` branch deploys to that environment over SSH (`docker compose pull` and `up -d`). Flyway migrations run on API startup. Added 2026-12-26: images are only built for `stage`. `prod` gets the same images, and only after an approval, so an urgent fix also goes through `stage`. Going back to an earlier version is started by hand and changes the images, never the database.
- **Secrets:** stored in GitHub Environments and in `.env` files on the server. Never in the repository.
- **Backups:** nightly `pg_dump` of both databases to storage outside the VM. Restore is tested at least once before release. Added 2026-12-28: `prod` is also backed up before each deploy, and the deploy stops if that fails. Each backup is encrypted on the server with a public key (age), and only the operator has the private key. The server keeps them for 14 days. The storage outside the VM is the operator's Mac, which fetches them with a user that can only read them and keeps them for 30 days, and an SSD that is copied to by hand and kept for 90 days. The server has no access to either. Hetzner's own backup of the VM is an extra.
- **Access:** only ports 80, 443 and 22 are open. SSH with keys only.

## Alternatives considered

- **AWS (EC2 or Lightsail):** familiar, but more expensive and more moving parts for an MVP.
- **Platform as a service (e.g. Render, Fly.io):** least operations, but managed PostgreSQL becomes more expensive, and there is no infrastructure-as-code work.
- **A separate VM per environment:** full isolation, but double cost and operations.
- **Backups in object storage (e.g. S3 or a Hetzner Storage Box):** would not depend on the Mac being on, but the server would hold a key that can write to it, and there would be one more supplier with a data processing agreement. Can be added later, because the files are already encrypted.

## Consequences

- Low monthly cost and full control. The whole setup can be recreated from `infra/`.
- `stage` and `prod` share the VM's CPU and memory. A heavy test on `stage` can affect `prod`. The VM must be sized for two full stacks, which is measured and adjusted after the first deploy.
- A domain must be bought, and DNS records created for the two hostnames.
- A data processing agreement with Hetzner is needed when real farm data is stored.
- If the Mac is off for a long time, new backups are only on the server. A notification warns when the newest one on the Mac is more than 2 days old.
- If the private key is lost, the backups cannot be opened. It is in the operator's password manager.
- Operations (updates, backups, monitoring) are the developer's responsibility.
