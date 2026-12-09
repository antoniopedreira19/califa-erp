import { test } from "node:test";
import assert from "node:assert/strict";
import { lancarDiretoSchema } from "@/lib/ferias/lancar-direto-schema";

const UUID_FAKE = "11111111-1111-1111-1111-111111111111";
const COLAB_UUID = "22222222-2222-2222-2222-222222222222";

test("abono_combinado requer dias_abono > 0 + periodo_id", () => {
  const base = {
    colaborador_id: COLAB_UUID,
    periodo_id: UUID_FAKE,
    tipo: "abono_combinado",
    data_inicio: "2027-01-01",
    data_fim: "2027-01-20",
    dias_abono: 10,
  };
  assert.equal(lancarDiretoSchema.safeParse(base).success, true);
  assert.equal(
    lancarDiretoSchema.safeParse({ ...base, dias_abono: 0 }).success,
    false,
  );
  assert.equal(
    lancarDiretoSchema.safeParse({ ...base, periodo_id: null }).success,
    false,
  );
});

test("abono_excepcional requer dias_abono = 0 (não é combinado)", () => {
  const base = {
    colaborador_id: COLAB_UUID,
    periodo_id: UUID_FAKE,
    tipo: "abono_excepcional",
    data_inicio: "2027-01-01",
    data_fim: "2027-01-15",
    dias_abono: 0,
  };
  assert.equal(lancarDiretoSchema.safeParse(base).success, true);
  assert.equal(
    lancarDiretoSchema.safeParse({ ...base, dias_abono: 5 }).success,
    false,
  );
});

test("usufruto proíbe dias_abono > 0", () => {
  const r = lancarDiretoSchema.safeParse({
    colaborador_id: COLAB_UUID,
    periodo_id: UUID_FAKE,
    tipo: "usufruto",
    data_inicio: "2027-01-01",
    data_fim: "2027-01-20",
    dias_abono: 5,
  });
  assert.equal(r.success, false);
});

// saldo_override é opcional (default false) — checkbox "Lançamento retroativo"
// do RH liga pra bypassar fn_valida_saldo_periodo em período sem saldo.
test("saldo_override: opcional, default false, aceita true", () => {
  const base = {
    colaborador_id: COLAB_UUID,
    periodo_id: UUID_FAKE,
    tipo: "usufruto",
    data_inicio: "2026-01-05",
    data_fim: "2026-01-11",
    dias_abono: 0,
  };
  const semFlag = lancarDiretoSchema.safeParse(base);
  assert.equal(semFlag.success, true);
  assert.equal(semFlag.success && semFlag.data.saldo_override, false);

  const comFlag = lancarDiretoSchema.safeParse({ ...base, saldo_override: true });
  assert.equal(comFlag.success, true);
  assert.equal(comFlag.success && comFlag.data.saldo_override, true);
});

// Pré-2026-11-25 abono_avulso rodava com periodo_id=null e nunca abatia saldo.
// Agora exige o aquisitivo de origem, igual qualquer outro tipo.
test("abono_avulso: periodo_id obrigatório + dias_abono=0", () => {
  const base = {
    colaborador_id: COLAB_UUID,
    periodo_id: UUID_FAKE,
    tipo: "abono_avulso",
    data_inicio: "2027-01-01",
    data_fim: "2027-01-10",
    dias_abono: 0,
  };
  assert.equal(lancarDiretoSchema.safeParse(base).success, true);
  assert.equal(
    lancarDiretoSchema.safeParse({ ...base, periodo_id: null }).success,
    false,
  );
  assert.equal(
    lancarDiretoSchema.safeParse({ ...base, dias_abono: 5 }).success,
    false,
  );
});
