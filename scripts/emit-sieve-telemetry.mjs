import fs from 'node:fs';

const SIEVE = process.env.SIEVE_URL || 'http://127.0.0.1:3072';
const kind = process.argv[2] || 'ncsound.telemetry';
const subject = process.argv[3] || 'manual';
const props = process.argv[4] ? JSON.parse(process.argv[4]) : {};

const body = {
  events: [{
    source: 'ncsound-daw',
    kind,
    subject: { kind: 'project', id: 'ncsound-daw-main' },
    session: subject,
    dataClass: 'operational',
    severity: 'info',
    props,
  }]
};

const res = await fetch(`${SIEVE}/ecosystem/events`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});
const text = await res.text();
console.log(res.status, text.slice(0, 500));
