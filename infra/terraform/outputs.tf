output "ipv4_address" {
  description = "For the A records of app.<domain> and stage.<domain>, and for the Ansible inventory."
  value       = hcloud_server.server.ipv4_address
}

output "ipv6_address" {
  description = "For the AAAA records of app.<domain> and stage.<domain>."
  value       = hcloud_server.server.ipv6_address
}
