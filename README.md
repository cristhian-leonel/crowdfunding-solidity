# Crowdfunding — Smart Contract en Solidity

![Tests](https://github.com/cristhian-leonel/crowdfunding-solidity/actions/workflows/test.yml/badge.svg)
![Solidity](https://img.shields.io/badge/Solidity-0.8.24-363636?logo=solidity)
![Hardhat](https://img.shields.io/badge/Hardhat-2.x-yellow)
![License](https://img.shields.io/badge/license-MIT-blue)

Contrato de financiamiento colectivo (tipo Kickstarter) en Ethereum:

- Cualquiera puede **aportar ETH** mientras la campaña esté activa.
- Si al llegar la fecha límite se alcanzó la **meta**, el creador **retira** los fondos.
- Si **no** se alcanzó, cada aportante **recupera** su dinero.
- El creador puede **cancelar** la campaña antes de la fecha límite; los aportantes recuperan su dinero de inmediato.

## Conceptos aplicados

| Concepto | Dónde |
|---|---|
| `payable` y manejo de ETH | `contribute()` |
| `mapping` para saldos por dirección | `contributions` |
| `immutable` para ahorrar gas | `owner`, `goal`, `deadline` |
| Errores personalizados (`error` + `revert`) | todo el contrato |
| Eventos para indexar actividad | `Contributed`, `Withdrawn`, `Refunded`, `Cancelled` |
| `modifier` para control de acceso | `onlyOwner` |
| Máquina de estados (activa / cancelada / terminada) | `cancel()`, `refund()` |
| Patrón **pull over push** para reembolsos | `refund()` |
| Patrón **Checks-Effects-Interactions** contra reentrancy | `withdraw()`, `refund()` |
| Transferencias con `call` en lugar de `transfer` | `withdraw()`, `refund()` |

## Flujo

```
           contribute() ──► [Activa] ── deadline ──► ¿totalRaised >= goal?
                               │                        │
                               │       sí ◄─────────────┴─────────────► no
                               │       │                                 │
                               │ owner: withdraw()              aportantes: refund()
                               │                                         ▲
                               └── owner: cancel() ──► [Cancelada] ──────┘
                                                      (reembolso inmediato)
```

## Uso

```bash
npm install
npx hardhat compile
npx hardhat test
npx hardhat coverage
```

Desplegar en una red local:

```bash
npx hardhat node
npx hardhat run scripts/deploy.js --network localhost
```

## Tests

26 tests con Mocha + Chai cubren despliegue, aportes, retiro, reembolsos, cancelación, control de acceso y casos límite de tiempo (`time.increase`).

## Estructura

```
contracts/Crowdfunding.sol      # contrato
test/Crowdfunding.test.js       # tests
scripts/deploy.js               # script de despliegue
.github/workflows/test.yml      # CI: corre los tests en cada push
```

## Próximos pasos

- [ ] Desplegar y verificar en la testnet Sepolia
- [ ] Soportar varias campañas en un solo contrato (factory)
- [ ] Aceptar tokens ERC-20 además de ETH
- [ ] Frontend con ethers.js

## Licencia

MIT
