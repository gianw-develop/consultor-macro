/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { generateKeyPairSync, sign } = require('node:crypto');
const { otpEmail, parseOtpEvent, verifyNeonSignature } = require('../.foundation-test-build/shared/server/otp-email.js');

// Firma de prueba con el mismo formato que Neon (JWS separado, EdDSA/Ed25519).
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const jwks = { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1' }] };
const evento = JSON.stringify({ event_id: 'ev1', event_type: 'send.otp', timestamp: '2026-12-08T18:00:00.000Z',
  user: { email: 'Yo@Ejemplo.es' }, event_data: { otp_code: '483920', otp_type: 'sign-in', expires_at: '2026-12-08T18:05:00.000Z' } });
function firma(raw, ts, key = privateKey) {
  const header = Buffer.from(JSON.stringify({ alg: 'EdDSA', kid: 'k1', b64: false })).toString('base64url');
  const payload = Buffer.from(ts + '.' + Buffer.from(raw, 'utf8').toString('base64url'), 'utf8').toString('base64url');
  return header + '..' + sign(null, Buffer.from(header + '.' + payload), key).toString('base64url');
}

test('solo se aceptan avisos firmados por Neon y recientes', () => {
  const ts = '1796148000000', now = 1796148000000;
  assert.ok(verifyNeonSignature(evento, { signature: firma(evento, ts), kid: 'k1', timestamp: ts }, jwks, now));
  assert.equal(verifyNeonSignature(evento + ' ', { signature: firma(evento, ts), kid: 'k1', timestamp: ts }, jwks, now), false);
  assert.equal(verifyNeonSignature(evento, { signature: firma(evento, ts), kid: 'otra', timestamp: ts }, jwks, now), false);
  assert.equal(verifyNeonSignature(evento, { signature: firma(evento, ts), kid: 'k1', timestamp: ts }, jwks, now + 6 * 60000), false);
  const otra = generateKeyPairSync('ed25519').privateKey;
  assert.equal(verifyNeonSignature(evento, { signature: firma(evento, ts, otra), kid: 'k1', timestamp: ts }, jwks, now), false);
  assert.equal(verifyNeonSignature(evento, { signature: 'basura', kid: 'k1', timestamp: ts }, jwks, now), false);
});

test('el correo AWNexus lleva el código, la caducidad y escapa el texto', () => {
  const ev = parseOtpEvent(JSON.parse(evento));
  assert.equal(ev.email, 'yo@ejemplo.es');
  assert.equal(ev.minutes, 5);
  const mail = otpEmail(ev);
  assert.equal(mail.subject, '483 920 es tu código de acceso · AWNexus');
  assert.ok(mail.html.includes('483 920') && mail.html.includes('Caduca en 5 minutos') && mail.html.includes('AWNEXUS TERMINAL'));
  assert.ok(mail.text.includes('ignora este correo'));
  assert.equal(parseOtpEvent({ event_type: 'user.created' }), null);
  assert.throws(() => parseOtpEvent({ event_type: 'send.otp', user: {}, event_data: { otp_code: '1' } }));
});
