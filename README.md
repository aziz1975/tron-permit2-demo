# A relayer-sponsored USDT payment with Permit2 on TRON Nile

A successful payment **debits 1 Nile test USDT from the owner** and **credits 1 Nile test USDT to the recipient**. The relayer submits the payment to Permit2 and covers its network cost. The owner covers the cost of any token approval needed before the payment.

One local CLI plays both signing roles. The owner signs a permit naming the relayer as spender. The relayer then signs the Nile transaction and supplies the recipient address, so the owner trusts it to pay the intended recipient.

| Address printed by the CLI | How to identify it in a funded run | Role |
| --- | --- | --- |
| `Owner` | Public address of the wallet whose key is in `OWNER_PRIVATE_KEY` | Holds the USDT and signs the permit |
| `Relayer` | Public address of the wallet whose key is in `RELAYER_PRIVATE_KEY` | Authorized spender and transaction sender |
| `Recipient` | The Base58 address in `RECIPIENT_ADDRESS` | Receives the USDT. Only its public address is needed |

## Testing

### 1. Install dependencies and run the offline checks

Run the commands in order from the project directory. Use Node 24.23.0. If you use nvm, the first command selects the version in `.nvmrc`.

| Command | Expected result | Account debited | Account credited |
| --- | --- | --- | --- |
| `nvm install` | Node 24.23.0 is ready to use | None | None |
| `npm ci` | npm installs the dependencies listed in the lockfile | None | None |
| `npm run check` | TypeScript exits successfully with no errors | None | None |
| `npm test` | The signing domain, relayer/recipient encoding, and transfer receipt checks pass | None | None |

### Configure the Nile endpoint and contracts

Both `npm run demo` and `npm run pay` read the three settings below from `.env` or your shell environment. The offline tests use the public settings in `.env.example`. For a new checkout, copy the template before running either network command.

```sh
cp -n .env.example .env
```

**Debited: none. Credited: none.** For an existing `.env`, add any missing network settings from [.env.example](.env.example).

| Variable | Value to supply |
| --- | --- |
| `NILE_HOST` | Nile full-node base URL. The CLI appends `/jsonrpc` for JSON-RPC calls. |
| `NILE_PERMIT2` | Base58 address of the deployed Nile Permit2 contract used for approvals, signing, and redemption |
| `NILE_USDT` | Base58 address of the Nile test USDT contract used for token operations |

### 2. Optional keyless preview on Nile

```sh
npm run demo
```

The temporary owner signs a permit for **up to 1 test USDT**. The preview requests **0 USDT** at redemption so you can exercise Permit2’s signature check with empty wallets.

1. **Create temporary wallets locally.** npm runs `node --env-file-if-exists=.env src/demo.ts` without the `--pay` flag. The CLI reads `NILE_HOST`, `NILE_PERMIT2`, and `NILE_USDT` and generates fresh owner, relayer, and recipient addresses. It skips the configured wallet keys and recipient address.
2. **Check the network and contracts.** The CLI connects to the `/jsonrpc` endpoint on `NILE_HOST`, verifies the Nile chain ID, and checks its signing domain against Permit2’s `DOMAIN_SEPARATOR()`. It reads the token’s `decimals()` to express one USDT in base units. Preview mode skips the balance check and token approval.
3. **Sign the permit locally.** The permit names the token, amount cap, authorized relayer, random single-use nonce, and ten-minute deadline. The CLI checks Permit2’s `nonceBitmap` to confirm the nonce is unused. The temporary owner signs the permit, and the CLI verifies the signature against the owner’s address.
4. **Simulate redemption on Nile.** The CLI sends an `eth_call` for `permitTransferFrom` with the relayer as caller, the temporary recipient as destination, and `requestedAmount = 0`. The node executes the call against the deployed contracts and discards the simulated changes, including nonce consumption.

`Preview passed` means Nile accepted the signed permit for that zero-value redemption. **No account is debited or credited, and no wallet pays a network fee.** The funded test in step 3 requires your own wallets, sufficient USDT, and an allowance for Permit2.

### 3. Configure and fund three distinct Nile addresses

For a funded payment, fill in `OWNER_PRIVATE_KEY`, `RELAYER_PRIVATE_KEY`, and `RECIPIENT_ADDRESS` in your existing `.env` using disposable Nile wallets. If you used the earlier two-wallet demo, put the previous recipient’s public address in `RECIPIENT_ADDRESS` and configure a separate `RELAYER_PRIVATE_KEY`.

Use the [Nile faucet](https://nileex.io/join/getJoinPage) to prepare the following balances.

| Funding action | Account credited | What it covers |
| --- | --- | --- |
| Request test USDT for the owner | Owner receives faucet USDT | The owner needs at least 1 USDT for the payment |
| Request test TRX for the owner if needed | Owner receives faucet TRX | Resources for a required approval |
| Request test TRX for the relayer if needed | Relayer receives faucet TRX | Resources for submitting the payment |

The faucet supplies the funds. None of the three demo accounts spends tokens for these requests. The recipient can start with zero USDT. After funding, record all three USDT balances on Nile TRONSCAN so you can compare them after the payment.

### 4. Send one test USDT

Before running this command, verify the recipient’s Base58 address and the two wallet identities in your configuration. The CLI broadcasts automatically. Each successful run sends a new payment.

```sh
npm run pay
```

The CLI prints the three public addresses as `Owner`, `Relayer`, and `Recipient`. Use them to match the balance changes below to the transaction receipt.

| Stage inside `npm run pay` | USDT debited | USDT credited | Network cost |
| --- | --- | --- | --- |
| Read balances and allowance | None | None | None |
| Approve Permit2, if needed | None | None | **Owner** covers each approval transaction |
| Owner signs the permit and the CLI simulates the full payment | None | None | None |
| Relayer submits the payment and it succeeds | **Owner −1 USDT** | **Recipient +1 USDT** | **Relayer** covers redemption |
| CLI reads the receipt, nonce, and recipient balance | None | None | None |

Approval grants Permit2 permission to pull the owner’s USDT. With zero allowance, the owner approves one USDT. With a positive allowance below one USDT, the owner first resets it to zero and then approves one USDT, paying for both transactions. A sufficient allowance skips approval. The signed permit expires ten minutes after signing.

Network costs use Energy and Bandwidth. If available resources cover the transaction, the fee can be zero TRX. Otherwise the submitting account pays the applicable TRX fee. The 100 TRX energy fee limit on each submitted transaction is a cap. Read the receipt for the actual cost.

### 5. Verify the debit, credit, and fee payer

1. Look for `Paid 1 test USDT. Nonce consumed.` The recipient balance on that line is its **total after payment**. For example, a recipient starting with 4 USDT should show 5 USDT.
2. Open the **Relayer-sponsored payment** link printed by the CLI. On Nile TRONSCAN, the transaction sender should match `Relayer`, and the called contract should match the configured `NILE_PERMIT2` address. In the USDT `Transfer` event, check **from = Owner**, **to = Recipient**, and **amount = 1 USDT**.
3. Compare the three USDT balances with step 3. For this payment alone, the expected changes are **owner −1, recipient +1, relayer 0**. The CLI reports the redemption cost under `Relayer transaction fee` and `Energy used`. Any **Owner-funded token approval** link has its own receipt and owner-paid cost.

Viewing an explorer link only reads chain data. If the CLI times out after printing a transaction link, check that transaction’s status before rerunning the payment. An approval may already be confirmed even if redemption has yet to succeed.

## Read the code

- [src/permit.ts](src/permit.ts) defines the signing domain, message fields, and single-token calldata. TRON Base58 addresses become 20-byte addresses for Solidity encoding.
- [src/demo.ts](src/demo.ts) runs the approval, owner signature, and relayer-sponsored redemption.
- [Article draft for X](article-for-x.txt) is plain text, ready to paste into the editor.

| Nile contract | Configuration variable | Source |
| --- | --- | --- |
| SUN Permit2 | `NILE_PERMIT2` | [SUN deployment list](https://docs.sun.io/protocols/sunswap-v4/reference/contract/) |
| Faucet USDT | `NILE_USDT` | [Nile faucet](https://nileex.io/join/getJoinPage) |

For the fields the contract hashes and the checks it performs during redemption, see SUN’s [PermitHash](https://github.com/sun-protocol/sunswap-permit2/blob/HEAD/contracts/libraries/PermitHash.sol) and [SignatureTransfer](https://github.com/sun-protocol/sunswap-permit2/blob/HEAD/contracts/SignatureTransfer.sol).
