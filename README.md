# Crowdfunding — Smart Contract en Solidity

![Tests](https://github.com/cristhian-leonel/crowdfunding-solidity/actions/workflows/test.yml/badge.svg)
![Solidity](https://img.shields.io/badge/Solidity-0.8.24-363636?logo=solidity)
![Hardhat](https://img.shields.io/badge/Hardhat-2.x-yellow)
![License](https://img.shields.io/badge/license-MIT-blue)

Contrato de financiamiento colectivo (tipo Kickstarter) en Ethereum:

- Cualquiera puede **aportar ETH** mientras la campaña esté activa y no se haya alcanzado la meta, respetando el aporte mínimo.
- Cada campaña tiene un **título** público de hasta 100 bytes, guardado en el contrato.
- Cada campaña dura como máximo **365 días**, para que los aportes no queden bloqueados indefinidamente.
- Si al llegar la fecha límite se alcanzó la **meta**, el creador **retira** los fondos a la dirección que elija. Tiene **30 días** para hacerlo.
- Si no retira en ese plazo, los aportantes **recuperan** su dinero, para que los fondos no queden bloqueados.
- Si **no** se alcanzó, cada aportante **recupera** su dinero.
- Cualquiera puede **crear su propia campaña** desde la factory; cada una es un contrato independiente con sus propios fondos.
- El creador puede **cancelar** la campaña antes de la fecha límite; los aportantes recuperan su dinero de inmediato.

## Contratos en Sepolia

| Contrato | Dirección | Código verificado |
|---|---|---|
| `CrowdfundingFactory` | [`0xde100D4d8c5433A9e7d89aD1C8175673a74DF3C1`](https://sepolia.etherscan.io/address/0xde100D4d8c5433A9e7d89aD1C8175673a74DF3C1) | [Sourcify](https://repo.sourcify.dev/11155111/0xde100D4d8c5433A9e7d89aD1C8175673a74DF3C1) |
| Campaña de ejemplo | [`0x8dF1C862cE760f383b684907dA9A1E719AB8559B`](https://sepolia.etherscan.io/address/0x8dF1C862cE760f383b684907dA9A1E719AB8559B) | [Sourcify](https://repo.sourcify.dev/11155111/0x8dF1C862cE760f383b684907dA9A1E719AB8559B) |

## Conceptos aplicados

| Concepto | Dónde |
|---|---|
| `payable` y manejo de ETH | `contribute()` |
| `mapping` para saldos por dirección | `contributions` |
| `immutable` para ahorrar gas | `owner`, `goal`, `deadline`, `withdrawalDeadline`, `minContribution` |
| Errores personalizados (`error` + `revert`) | todo el contrato |
| Eventos para indexar actividad | `Contributed`, `Withdrawn`, `Refunded`, `Cancelled`, `CampaignCreated` |
| `modifier` para control de acceso | `onlyOwner` |
| Máquina de estados (activa / cancelada / terminada) | `cancel()`, `refund()` |
| Patrón **pull over push** para reembolsos | `refund()` |
| Patrón **Checks-Effects-Interactions** contra reentrancy | `withdraw()`, `refund()` |
| Patrón **factory** (un contrato que despliega otros) | `CrowdfundingFactory.createCampaign()` |
| Lecturas paginadas | `getCampaigns()`, `getCampaignsByOwner()` |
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

Si se alcanzó la meta pero el owner no llama a `withdraw()` antes de `withdrawalDeadline`, se habilita `refund()`.

## Uso

```bash
npm install
npx hardhat compile
npx hardhat test
npx hardhat coverage
```

Desplegar la factory en una red local:

```bash
# Terminal 1
npx hardhat node

# Terminal 2
npx hardhat run scripts/deploy.js --network localhost
```

Crear una campaña de ejemplo con la dirección que imprimió el paso anterior:

```bash
# Linux / macOS / Git Bash
FACTORY_ADDRESS=0x... npx hardhat run scripts/create-campaign.js --network localhost

# PowerShell
$env:FACTORY_ADDRESS="0x..."; npx hardhat run scripts/create-campaign.js --network localhost
```

## Frontend

Página estática con ethers.js, sin paso de compilación. Permite ver campañas sin wallet y, con MetaMask, crear, aportar, retirar, cancelar y recuperar aportes.

Con el nodo local corriendo y la factory desplegada (pasos anteriores):

```bash
npx serve frontend
```

Para usar MetaMask en local, importa una de las cuentas de prueba que imprime `npx hardhat node`. Esas claves son públicas: nunca les envíes fondos reales.

La red y la dirección de la factory se configuran en `frontend/config.js`. En `localhost` se usa Hardhat; agrega `?network=sepolia` a la URL para usar Sepolia.

## Despliegue en Sepolia

Necesitas una wallet solo para pruebas con ETH de Sepolia, una URL RPC y una API key de Etherscan. Copia `.env.example` como `.env` y completa los valores.

```bash
# Comprobar conexión, wallet y saldo (no envía transacciones)
npx hardhat run scripts/check-setup.js --network sepolia

# Desplegar la factory
npx hardhat run scripts/deploy.js --network sepolia

# Verificar el código en Etherscan (espera alrededor de un minuto tras el despliegue)
npx hardhat verify --network sepolia <DIRECCION_FACTORY>
```

## Tests

61 tests con Mocha + Chai cubren la factory, despliegue, aportes, retiro, plazo de retiro, reembolsos, cancelación, control de acceso, un ataque de reentrancy y casos límite de tiempo (`time.increase`). También comprueban que el frontend ofrezca exactamente las acciones que el contrato acepta en cada estado.

## Estructura

```
contracts/Crowdfunding.sol          # contrato de una campaña
contracts/CrowdfundingFactory.sol   # crea y registra campañas
contracts/mocks/                    # contratos auxiliares solo para tests
test/Crowdfunding.test.js           # tests de la campaña
test/CrowdfundingFactory.test.js    # tests de la factory
test/frontend.test.js               # la interfaz y el contrato siguen las mismas reglas
frontend/                           # interfaz web con ethers.js
scripts/check-setup.js              # comprueba la configuración antes de desplegar
scripts/deploy.js                   # despliega la factory
scripts/create-campaign.js          # crea una campaña de ejemplo
.github/workflows/test.yml          # CI: corre los tests en cada push a main y en cada PR
```

## Próximos pasos

- [x] Desplegar y verificar en la testnet Sepolia
- [x] Soportar varias campañas (factory)
- [ ] Aceptar tokens ERC-20 además de ETH
- [x] Frontend con ethers.js

## Licencia

MIT
