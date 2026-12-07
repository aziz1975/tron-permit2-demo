import { setTimeout as delay } from 'node:timers/promises';
import { Contract, JsonRpcProvider, Wallet, ZeroAddress, formatUnits, verifyTypedData } from 'ethers';
import { TronWeb } from 'tronweb';
import { NILE_HOST, NILE_PERMIT2, NILE_USDT, checkDomain, domain, evmAddress, hasPayment, makePermit, paymentData, types } from './permit.ts';

function demoWallet(variable: string, live: boolean) {
  if (!live) return Wallet.createRandom();
  const key = process.env[variable]?.replace(/^0x/, '');
  if (!key || !/^[a-f0-9]{64}$/i.test(key)) throw new Error(`Set ${variable} in .env to a Nile wallet private key.`);
  try { return new Wallet('0x' + key); }
  catch { throw new Error(`Invalid private key in ${variable}.`); }
}

// Sign the TRON transaction locally and wait for a solidified receipt.
async function submit(label: string, contract: string, data: string, privateKey: string) {
  const tron = new TronWeb({ fullHost: NILE_HOST, privateKey: privateKey.slice(2) });
  const { transaction } = await tron.transactionBuilder.triggerSmartContract(contract, '', {
    input: data.slice(2), txLocal: true, feeLimit: 100_000_000,
  });
  const signed = await tron.trx.sign(transaction);
  const url = 'https://nile.tronscan.org/#/transaction/' + signed.txID;
  console.log(`${label}: ${url}`);
  const response = await tron.trx.sendRawTransaction(signed);
  if (!response.result) throw new Error(`${label} broadcast rejected: ${response.code ?? 'unknown reason'}`);
  for (let attempt = 0; attempt < 60; attempt++) {
    const info = await tron.trx.getTransactionInfo(signed.txID);
    if (info.id) {
      if (info.result === 'FAILED' || info.receipt?.result !== 'SUCCESS') throw new Error(`${label} failed: ${info.receipt?.result}. See ${url}`);
      return info;
    }
    await delay(3000);
  }
  throw new Error(`Confirmation pending. Check ${url} before starting another payment.`);
}

async function main() {
  const live = process.argv.includes('--pay');
  const owner = demoWallet('OWNER_PRIVATE_KEY', live);
  const relayer = demoWallet('RELAYER_PRIVATE_KEY', live);
  const to = live ? process.env.RECIPIENT_ADDRESS?.trim() : TronWeb.address.fromHex(Wallet.createRandom().address);
  if (!to || !to.startsWith('T') || !TronWeb.isAddress(to)) {
    throw new Error('Set RECIPIENT_ADDRESS to the recipient’s Base58 Nile address.');
  }
  const recipient = evmAddress(to);
  if (recipient === ZeroAddress || new Set([owner.address.toLowerCase(), relayer.address.toLowerCase(), recipient]).size !== 3) {
    throw new Error('Use three distinct addresses and a nonzero recipient.');
  }
  const rpc = new JsonRpcProvider(NILE_HOST + '/jsonrpc', undefined, { batchMaxCount: 1, cacheTimeout: -1 });
  try {
    const permit2 = new Contract(evmAddress(NILE_PERMIT2), [
      'function DOMAIN_SEPARATOR() view returns (bytes32)',
      'function nonceBitmap(address,uint256) view returns (uint256)',
    ], rpc);
    const token = new Contract(evmAddress(NILE_USDT), [
      'function decimals() view returns (uint8)',
      'function balanceOf(address) view returns (uint256)',
      'function allowance(address,address) view returns (uint256)',
      'function approve(address,uint256) returns (bool)',
    ], rpc);

    if ((await rpc.getNetwork()).chainId !== BigInt(domain.chainId)) throw new Error('Expected TRON Nile.');
    checkDomain(await permit2.DOMAIN_SEPARATOR());
    const decimals = await token.decimals();
    const amount = 10n ** decimals;
    const from = TronWeb.address.fromHex(owner.address);
    const sponsor = TronWeb.address.fromHex(relayer.address);
    console.log(`Nile test USDT · 1 USDT\nOwner     ${from}\nRelayer   ${sponsor} (redemption fee payer)\nRecipient ${to}`);

    if (live) {
      if (await token.balanceOf(owner.address) < amount) throw new Error(`Fund ${from} with at least 1 Nile test USDT.`);
      const allowance = await token.allowance(owner.address, domain.verifyingContract);
      if (allowance < amount) {
        const approve = (value: bigint) => submit('Owner-funded token approval', NILE_USDT,
          token.interface.encodeFunctionData('approve', [domain.verifyingContract, value]), owner.privateKey);
        if (allowance > 0n) await approve(0n);
        await approve(amount);
        if (await token.allowance(owner.address, domain.verifyingContract) < amount) throw new Error('Token approval did not take effect.');
      }
    }

    const permit = makePermit(relayer.address, amount);
    const nonceUsed = async () => {
      const bitmap: bigint = await permit2.nonceBitmap(owner.address, permit.nonce >> 8n);
      return (bitmap & (1n << (permit.nonce & 255n))) !== 0n;
    };
    if (await nonceUsed()) throw new Error('Generated nonce is already spent.');
    const signature = await owner.signTypedData(domain, types, permit);
    if (verifyTypedData(domain, types, permit, signature) !== owner.address) throw new Error('Signer mismatch.');
    console.log(`Owner signed a one-use permit. Expires ${new Date(permit.deadline * 1000).toISOString()}`);

    // A zero requested amount exercises signature verification on Nile with unfunded preview accounts.
    const data = paymentData(permit, owner.address, recipient, signature, live ? amount : 0n);
    await rpc.call({ from: relayer.address, to: domain.verifyingContract, data });
    if (!live) {
      console.log('Preview passed. Nile simulated a zero-value redemption. No transaction was broadcast.');
      return;
    }

    const receipt = await submit('Relayer-sponsored payment', NILE_PERMIT2, data, relayer.privateKey);
    if (!hasPayment(receipt.log ?? [], owner.address, recipient, amount)) {
      throw new Error('Confirmed receipt is missing the expected USDT Transfer event.');
    }
    if (!await nonceUsed()) throw new Error('Confirmed payment nonce still appears unused.');
    console.log(`Relayer transaction fee: ${formatUnits(receipt.fee ?? 0, 6)} TRX. Energy used: ${receipt.receipt.energy_usage_total ?? 0}.`);
    const balance = await token.balanceOf(recipient);
    console.log(`Paid 1 test USDT. Nonce consumed. Recipient balance: ${formatUnits(balance, decimals)} USDT.`);
  } finally {
    rpc.destroy();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
