import { randomBytes } from 'node:crypto';
import { Interface, TypedDataEncoder } from 'ethers';
import { TronWeb } from 'tronweb';

function requiredSetting(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Set ${name} in .env or the environment. See .env.example.`);
  return value;
}

function contractAddress(name: string) {
  const address = requiredSetting(name);
  if (!address.startsWith('T') || !TronWeb.isAddress(address)) {
    throw new Error(`${name} must be a Base58 TRON contract address.`);
  }
  return address;
}

function nileHost() {
  const url = URL.parse(requiredSetting('NILE_HOST'));
  if (!url || !['https:', 'http:'].includes(url.protocol) || url.search || url.hash) {
    throw new Error('NILE_HOST must be an HTTP(S) full-node base URL without a query or fragment.');
  }
  return url.href.replace(/\/+$/, '');
}

export const NILE_HOST = nileHost();
export const NILE_PERMIT2 = contractAddress('NILE_PERMIT2');
export const NILE_USDT = contractAddress('NILE_USDT');

// Typed data and Solidity calldata use the 20-byte address, without TRON's 41 prefix.
export function evmAddress(base58: string) {
  return '0x' + TronWeb.address.toHex(base58).slice(2);
}

export const domain = { name: 'Permit2', chainId: 0xcd8690dc, verifyingContract: evmAddress(NILE_PERMIT2) };
export const types = {
  TokenPermissions: [{ name: 'token', type: 'address' }, { name: 'amount', type: 'uint256' }],
  PermitTransferFrom: [
    { name: 'permitted', type: 'TokenPermissions' },
    { name: 'spender', type: 'address' },
    { name: 'nonce', type: 'uint256' },
    { name: 'deadline', type: 'uint256' },
  ],
};

export const paymentAbi = new Interface([
  'function permitTransferFrom(((address token,uint256 amount) permitted,uint256 nonce,uint256 deadline) permit,(address to,uint256 requestedAmount) transferDetails,address owner,bytes signature)',
]);

export function makePermit(spender: string, amount: bigint) {
  return {
    permitted: { token: evmAddress(NILE_USDT), amount },
    spender,
    nonce: BigInt('0x' + randomBytes(32).toString('hex')),
    deadline: Math.floor(Date.now() / 1000) + 600,
  };
}

export function paymentData(permit: ReturnType<typeof makePermit>, owner: string, recipient: string, signature: string, amount: bigint) {
  // Permit2 checks the relayer as msg.sender. The trusted relayer supplies the recipient.
  return paymentAbi.encodeFunctionData('permitTransferFrom', [
    permit, { to: recipient, requestedAmount: amount }, owner, signature,
  ]);
}

export function checkDomain(separator: string) {
  if (TypedDataEncoder.hashDomain(domain) !== separator.toLowerCase()) {
    throw new Error('Signing domain differs from the Nile Permit2 contract.');
  }
}

const transfers = new Interface(['event Transfer(address indexed from,address indexed to,uint256 value)']);

export function hasPayment(logs: { address: string; topics: string[]; data: string }[], owner: string, recipient: string, amount: bigint) {
  const topics = transfers.encodeFilterTopics('Transfer', [owner, recipient]).map(String);
  return logs.some(log =>
    log.address.toLowerCase() === evmAddress(NILE_USDT).slice(2) &&
    log.topics.length === topics.length &&
    topics.every((topic, index) => topic.slice(2) === log.topics[index].toLowerCase()) &&
    log.data.length === 64 && BigInt('0x' + log.data) === amount
  );
}
