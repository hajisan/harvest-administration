terraform {
  required_version = ">= 1.14"

  required_providers {
    hcloud = {
      source  = "hetznercloud/hcloud"
      version = "~> 1.72.0"
    }
  }

  # The state file is kept outside the repository. Its path is given to `terraform init`, see
  # infra/README.md. It must never be committed.
  backend "local" {}
}

# The API token is read from the environment variable HCLOUD_TOKEN and nowhere else.
provider "hcloud" {}
