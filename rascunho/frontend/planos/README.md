# Rascunho de Frontend — Tela de Planos e Créditos (`rascunho/frontend/planos/`)

Esta pasta guarda **protótipos visuais ainda não conectados às rotas de produção** (`src/app/`), para validar layout, textos, experiência de compra por créditos (Modelo 1) e qualificação do Plano Business antes de implementar backend/pagamentos.

## Arquivos
- `index.html`: protótipo interativo completo e autônomo (basta abrir no navegador ou rodar um servidor estático local). Inclui:
  - Simulador de saldo e consumo por ação (Aula rápida, Diagnóstico, Plano do semestre, Questão avulsa, Correção dissertativa);
  - Os 3 pacotes de créditos pré-pagos (R\$ 19 / R\$ 49 / R\$ 99) com modal simulado de **Checkout Pix**;
  - Formulário Business ("Sob consulta") com estimativa dinâmica de porte e pool de créditos.
- `planos-draft.tsx`: rascunho em React/TypeScript/Tailwind já usando os tokens visuais e componentes do PersonSchool para quando formos promover esta tela para `src/app/planos/page.tsx`.

## Como visualizar rapidamente no computador
Basta abrir o arquivo `rascunho/frontend/planos/index.html` diretamente no navegador (ou servir a pasta localmente com `npx serve rascunho/frontend/planos`).
