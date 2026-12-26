variable "server_type" {
  description = "Hetzner server type, e.g. cx33 (8 GB memory) or cpx22 (4 GB). A change on an existing server turns it off for some minutes."
  type        = string
  default     = "cx33"

  validation {
    condition     = !startswith(var.server_type, "cax")
    error_message = "The cax types are ARM, and the images are only built for x86."
  }
}

variable "location" {
  description = "Hetzner location in the EU: hel1 (Helsinki), nbg1 (Nuremberg) or fsn1 (Falkenstein). An existing server cannot be moved."
  type        = string
  default     = "hel1"

  validation {
    condition     = contains(["hel1", "nbg1", "fsn1"], var.location)
    error_message = "The data must stay in the EU (ADR-0008): use hel1, nbg1 or fsn1."
  }
}

variable "ssh_public_key_file" {
  description = "Path to the operator's public SSH key, the file that ends in .pub."
  type        = string

  validation {
    condition     = endswith(var.ssh_public_key_file, ".pub")
    error_message = "Give the public key, the file that ends in .pub. Never the private one."
  }
}
