# The server that runs stage and prod (ADR-0008). What is on it is Ansible's job (infra/ansible).

locals {
  ops_public_key = trimspace(file(pathexpand(var.ssh_public_key_file)))
}

resource "hcloud_ssh_key" "ops" {
  name       = "harvest-ops"
  public_key = local.ops_public_key

  lifecycle {
    # A key added in the console can have another comment at the end, and Terraform would replace the
    # key for that alone. The comment means nothing, so only the key itself is compared.
    ignore_changes = [public_key]

    postcondition {
      condition     = slice(split(" ", self.public_key), 0, 2) == slice(split(" ", local.ops_public_key), 0, 2)
      error_message = "The key harvest-ops at Hetzner is another key than the one in ssh_public_key_file."
    }
  }
}

# Outside the server, so it also covers a port that Docker opens past the server's own firewall.
# Incoming traffic that no rule allows is dropped. Outgoing traffic is not limited.
resource "hcloud_firewall" "server" {
  name = "harvest"

  dynamic "rule" {
    for_each = { SSH = "22", HTTP = "80", HTTPS = "443" }

    content {
      description = rule.key
      direction   = "in"
      protocol    = "tcp"
      port        = rule.value
      source_ips  = ["0.0.0.0/0", "::/0"]
    }
  }
}

resource "hcloud_server" "server" {
  name         = "harvest"
  server_type  = var.server_type
  location     = var.location
  image        = "ubuntu-26.04"
  ssh_keys     = [hcloud_ssh_key.ops.id]
  firewall_ids = [hcloud_firewall.server.id]
  backups      = true
  # Rescaling leaves the disk as it is, so the server can also be made smaller again.
  keep_disk = true

  # Hetzner refuses to delete or reinstall the server, also from its console.
  delete_protection  = true
  rebuild_protection = true

  lifecycle {
    # Terraform would lift the protection above by itself. This makes it stop instead. Deleting the
    # server deletes both databases, so it is a decision for a person and never a side effect.
    prevent_destroy = true

    # Only used when the server is created. Hetzner does not say which key an existing server was
    # created with, so without this an imported server would be replaced.
    ignore_changes = [ssh_keys, image, user_data]
  }
}
