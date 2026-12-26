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
- **Backups:** nightly `pg_dump` of both databases to storage outside the VM. Restore is tested at least once before release.
- **Access:** only ports 80, 443 and 22 are open. SSH with keys only.

## Alternatives considered

- **AWS (EC2 or Lightsail):** familiar, but more expensive and more moving parts for an MVP.
- **Platform as a service (e.g. Render, Fly.io):** least operations, but managed PostgreSQL becomes more expensive, and there is no infrastructure-as-code work.
- **A separate VM per environment:** full isolation, but double cost and operations.

## Consequences

- Low monthly cost and full control. The whole setup can be recreated from `infra/`.
- `stage` and `prod` share the VM's CPU and memory. A heavy test on `stage` can affect `prod`. The VM must be sized for two full stacks, which is measured and adjusted after the first deploy.
- A domain must be bought, and DNS records created for the two hostnames.
- A data processing agreement with Hetzner is needed when real farm data is stored.
- Operations (updates, backups, monitoring) are the developer's responsibility.
