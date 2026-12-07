import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Wallet, verifyTypedData, id, zeroPadValue, toBeHex } from 'ethers';
import { checkDomain, domain, evmAddress, hasPayment, makePermit, paymentAbi, paymentData, types, NILE_USDT } from '../src/permit.ts';

test('the local domain matches the deployed Nile domain separator', () => {
  checkDomain('0xe7b78607f21dc61c0f1743639a2e5e0389476396bb887563161db36f84149bb6');
  assert.throws(() => checkDomain('0x00'));
});

test('the signed spender is the relayer and the calldata pays a separate recipient', async () => {
  const owner = Wallet.createRandom();
  const relayer = Wallet.createRandom();
  const recipient = Wallet.createRandom();
  const amount = 1_000_000n;
  const permit = makePermit(relayer.address, amount);
  const signature = await owner.signTypedData(domain, types, permit);
  assert.equal(verifyTypedData(domain, types, permit, signature), owner.address);
  const call = paymentAbi.decodeFunctionData('permitTransferFrom', paymentData(permit, owner.address, recipient.address, signature, amount));
  assert.equal(call.permit.permitted.token.toLowerCase(), evmAddress(NILE_USDT));
  assert.equal(call.permit.permitted.amount, amount);
  assert.equal(call.permit.nonce, permit.nonce);
  assert.equal(call.permit.deadline, BigInt(permit.deadline));
  assert.equal(permit.spender, relayer.address);
  assert.equal(call.transferDetails.to, recipient.address);
  assert.notEqual(call.transferDetails.to, permit.spender);
  assert.equal(call.transferDetails.requestedAmount, amount);
  assert.equal(call.owner, owner.address);
  assert.equal(call.signature, signature);
});

test('payment confirmation matches the token, parties and raw amount in one receipt log', () => {
  const owner = Wallet.createRandom().address;
  const recipient = Wallet.createRandom().address;
  const topics = [id('Transfer(address,address,uint256)'), zeroPadValue(owner, 32), zeroPadValue(recipient, 32)];
  const log = {
    address: evmAddress(NILE_USDT).slice(2),
    topics: topics.map(topic => topic.slice(2).toLowerCase()),
    data: toBeHex(1_000_000, 32).slice(2),
  };
  assert.ok(hasPayment([log], owner, recipient, 1_000_000n));
  assert.ok(!hasPayment([log], recipient, owner, 1_000_000n));
  assert.ok(!hasPayment([log], owner, recipient, 2n));
  assert.ok(!hasPayment([{ ...log, address: owner }], owner, recipient, 1_000_000n));
});
