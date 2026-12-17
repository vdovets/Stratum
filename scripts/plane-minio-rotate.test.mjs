import test from 'node:test';
import assert from 'node:assert/strict';
import { replaceRootUser, extractBucket, buildRotatedEnv, inspectPair, buildS3CheckScript } from './plane-minio-rotate.mjs';

const compose = `services:
  minio:
    environment:
      MINIO_ROOT_USER: olduser
      MINIO_ROOT_PASSWORD: \${MINIO_ROOT_PASSWORD}
      AWS_ACCESS_KEY_ID: \${AWS_ACCESS_KEY_ID}
      AWS_SECRET_ACCESS_KEY: \${AWS_SECRET_ACCESS_KEY}
      AWS_S3_BUCKET_NAME: plane-bucket
`;
const env = [
  { name: 'MINIO_ROOT_PASSWORD', value: 'oldpass' },
  { name: 'AWS_ACCESS_KEY_ID', value: 'olduser' },
  { name: 'AWS_SECRET_ACCESS_KEY', value: 'oldpass' },
];

test('replaceRootUser replaces literal and is idempotent', () => {
  const once = replaceRootUser(compose);
  assert.match(once, /MINIO_ROOT_USER: \$\{MINIO_ROOT_USER\}/);
  assert.equal(replaceRootUser(once), once);
  assert.equal(extractBucket(compose), 'plane-bucket');
});

test('rotated env keeps other keys and updates all four', () => {
  const next = buildRotatedEnv(env.concat([{ name: 'OTHER', value: 'x' }]), 'newuser', 'newpass');
  const map = Object.fromEntries(next.map((e) => [e.name, e.value]));
  assert.equal(map.MINIO_ROOT_USER, 'newuser');
  assert.equal(map.MINIO_ROOT_PASSWORD, 'newpass');
  assert.equal(map.AWS_ACCESS_KEY_ID, 'newuser');
  assert.equal(map.AWS_SECRET_ACCESS_KEY, 'newpass');
  assert.equal(map.OTHER, 'x');
});

test('inspectPair detects consistency and literal user', () => {
  const pair = inspectPair(env, compose);
  assert.equal(pair.literal, true);
  assert.equal(pair.bucket, 'plane-bucket');
  const bad = env.map((e) => e.name === 'AWS_SECRET_ACCESS_KEY' ? { ...e, value: 'other' } : e);
  assert.throws(() => inspectPair(bad, compose), /не согласованы/);
  assert.match(buildS3CheckScript('plane-bucket'), /mc ls "local\/\$\{BUCKET\}"/);
});
