# Future work

Ordered roughly by value. None of it is claimed as done.

1. **Run it on a public host.** Provision a VM or container platform, point a DNS name at it, fill `.env`, `docker compose up -d`, then verify with `infra/scripts/healthcheck.sh` and the smoke test. See [DEPLOYMENT.md](DEPLOYMENT.md).
2. **Validate with real data under authorisation.** Re-train the anomaly/auth models on an authorised customer baseline; measure false-alarm rate and detection delay on it; re-derive the alarm rule and the severity mapping with the existing tuning scripts.
3. **Learned correlation.** Replace hand-set priors with estimates from labelled incidents; calibrate `verdict_strength` into a probability; evaluate on historic incident data.
4. **Deep-learning RUL.** Train and evaluate an LSTM/TCN on C-MAPSS (FD001–FD004) against the gradient-boosted reference before making any claim about it.
5. **Multi-replica operation.** Redis-backed rate limiter and token budget; engine as a separate worker; SSE/WebSocket fan-out through a broker.
6. **Streaming assistant responses**, richer tools (compare assets, explain a model decision), and a measured evaluation set for answer quality and citation accuracy once an API key is available.
7. **Security hardening.** MFA/SSO, nonce-based CSP, tamper-evident audit storage, dependency scanning (`pip-audit`, `npm audit`) in CI, an external penetration test.
8. **Integrations.** OPC UA / MQTT ingestion, SIEM export (syslog/CEF), ticketing, e-mail/Slack notifications.
9. **Operations.** Alerting rules for Prometheus, tracing, automated backup shipping to object storage and a tested restore drill.
10. **Product.** Multi-tenant organisations, per-site topology editor, scenario authoring, report PDF export, internationalisation.
