describe("PT-CSSE-001 | Mocks Controlados (cy.intercept) - ViaCEP & BrasilAPI", () => {
  const APP_URL = "http://localhost:5173";
  const API_URL = "http://localhost:4000/api/v1";

  beforeEach(() => {
    // 1. Login na aplicação
    cy.visit(APP_URL);
    cy.contains("label", "Email").find("input").clear().type("admin@cristianose.local");
    cy.contains("label", "Senha").find("input").clear().type("CristianoSE@2026");
    cy.contains("button", "Entrar").click();

    // 2. Abre o modal de cadastro rápido de cliente
    cy.contains("button", "Cliente").click();
    cy.get(".modal").should("be.visible");
  });

  // =========================================================================
  // CT-006 [Positivo]: Preenchimento automático via ViaCEP
  // =========================================================================
  it("CT-006 [Positivo - ViaCEP]: Deve preencher logradouro, bairro, cidade e UF com CEP válido mockado", () => {
    // Registra o intercept ANTES de digitar o 8º dígito
    cy.intercept("GET", "https://viacep.com.br/ws/01310100/json/", {
      statusCode: 200,
      delay: 150, // Simula latência real de rede
      body: {
        cep: "01310-100",
        logradouro: "Avenida Paulista",
        complemento: "de 612 a 1510 - lado par",
        bairro: "Bela Vista",
        localidade: "São Paulo",
        uf: "SP",
      },
    }).as("mockViaCepSucesso");

    cy.get(".modal").contains("label", "CEP").find("input").type("01310100");
    cy.wait("@mockViaCepSucesso");

    // Valida se o estado React atualizou os inputs corretamente
    cy.get(".modal").contains("label", "Rua").find("input").should("have.value", "Avenida Paulista");
    cy.get(".modal").contains("label", "Bairro").find("input").should("have.value", "Bela Vista");
    cy.get(".modal").contains("label", "Cidade").find("input").should("have.value", "São Paulo");
  });

  // =========================================================================
  // CT-007 [Positivo]: Consulta de CNPJ via BrasilAPI
  // =========================================================================
  it("CT-007 [Positivo - BrasilAPI]: Deve preencher razão social, email e telefone ao informar CNPJ válido", () => {
    cy.intercept("GET", "https://brasilapi.com.br/api/cnpj/v1/11222333000181", {
      statusCode: 200,
      body: {
        cnpj: "11222333000181",
        razao_social: "CONSTRUTORA E ELÉTRICA ALFA LTDA",
        email: "engenharia@alfa.com.br",
        ddd_telefone_1: "1133339999",
      },
    }).as("mockBrasilApiSucesso");

    // Seleciona PJ (condição obrigatória no workflows.tsx para disparar o fetch)
    cy.get(".modal").contains("label", "Tipo").find("select").select("PJ");
    cy.get(".modal").contains("label", "CPF/CNPJ").find("input").type("11222333000181");

    cy.wait("@mockBrasilApiSucesso");

    cy.get(".modal")
      .contains("label", "Nome/Razão social")
      .find("input")
      .should("have.value", "CONSTRUTORA E ELÉTRICA ALFA LTDA");
    cy.get(".modal").contains("label", "Email").find("input").should("have.value", "engenharia@alfa.com.br");
    cy.get(".modal").contains("label", "WhatsApp").find("input").should("have.value", "1133339999");
  });

  // =========================================================================
  // CT-019 [Negativo]: CEP inexistente (ViaCEP retorna HTTP 200 com { erro: true })
  // =========================================================================
  it("CT-019 [Negativo - ViaCEP]: Não deve sobrescrever ou quebrar campos quando CEP não existir", () => {
    cy.intercept("GET", "https://viacep.com.br/ws/99999999/json/", {
      statusCode: 200,
      body: { erro: true },
    }).as("mockViaCepInexistente");

    // Pré-preenche manualmente para garantir que o retorno { erro: true } não apague dados existentes
    cy.get(".modal").contains("label", "Rua").find("input").type("Rua Manual Teste");
    cy.get(".modal").contains("label", "CEP").find("input").type("99999999");

    cy.wait("@mockViaCepInexistente");

    cy.get(".modal").contains("label", "Rua").find("input").should("have.value", "Rua Manual Teste");
    cy.get(".modal").contains("label", "Cidade").find("input").should("have.value", "");
  });

  // =========================================================================
  // RT-07 [Resiliência]: Indisponibilidade (HTTP 500 / Queda de Rede) na BrasilAPI e ViaCEP
  // =========================================================================
  it("RT-07 [Resiliência - Falha Externa]: Deve manter formulário utilizável mesmo com erro 500/timeout nas APIs", () => {
    // Simula queda total na BrasilAPI (HTTP 503) e falha de rede no ViaCEP
    cy.intercept("GET", "https://brasilapi.com.br/api/cnpj/v1/*", {
      statusCode: 503,
      body: { message: "Service Unavailable" },
    }).as("mockBrasilApiFora");

    cy.intercept("GET", "https://viacep.com.br/ws/*/json/", {
      forceNetworkError: true, // Simula queda de conexão / timeout
    }).as("mockViaCepQueda");

    // Intercepta o POST local para validar que o usuário consegue concluir o cadastro manualmente
    cy.intercept("POST", `${API_URL}/clientes`, {
      statusCode: 201,
      body: { _id: "65f000000000000000000001", nome_razao_social: "Empresa Contingência LTDA" },
    }).as("mockSalvarCliente");

    cy.get(".modal").contains("label", "Tipo").find("select").select("PJ");
    cy.get(".modal").contains("label", "CPF/CNPJ").find("input").type("44555666000199");
    cy.wait("@mockBrasilApiFora");

    // Usuário preenche manualmente após falha da API externa
    cy.get(".modal").contains("label", "Nome/Razão social").find("input").type("Empresa Contingência LTDA");
    cy.get(".modal").contains("label", "CEP").find("input").type("04571010");
    cy.wait("@mockViaCepQueda");

    cy.get(".modal").contains("label", "Rua").find("input").type("Av. Engenheiro Luís Carlos Berrini");
    cy.get(".modal").contains("label", "Número").find("input").type("500");

    cy.contains("button", "Salvar cliente").click();
    cy.wait("@mockSalvarCliente");

    cy.get(".notice").should("contain.text", "Cliente salvo");
  });
});