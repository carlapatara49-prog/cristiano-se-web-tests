describe("PT-CSSE-001 | Suíte Automatizada E2E Frontend (Cypress)", () => {
  const APP_URL = "http://localhost:5173";
  const API_URL = "http://localhost:4000/api/v1";

  const fazerLogin = () => {
    cy.visit(APP_URL);
    cy.contains("label", "Email").find("input").clear().type("admin@cristianose.local");
    cy.contains("label", "Senha").find("input").clear().type("CristianoSE@2026");
    cy.contains("button", "Entrar").click();
    cy.contains("h2", "Olá, equipe Cristiano Silva").should("be.visible");
  };

  // =========================================================================
  // CENÁRIOS POSITIVOS DE INTERFACE E INTEGRAÇÃO
  // =========================================================================
  describe("Cenários Positivos - Frontend & Integrações", () => {
    beforeEach(() => {
      fazerLogin();
    });

    it("CT-003, CT-006 e CT-007 [RF-02, RF-04]: Cadastro rápido de cliente PJ com consulta automática ViaCEP e BrasilAPI", () => {
      // Intercepta BrasilAPI e ViaCEP para garantir determinismo no teste
      cy.intercept("GET", "https://brasilapi.com.br/api/cnpj/v1/11222333000181", {
        statusCode: 200,
        body: {
          razao_social: "ELÉTRICA SÃO PAULO LTDA",
          email: "contato@eletricasp.com.br",
          ddd_telefone_1: "1132224444",
        },
      }).as("getCnpj");

      cy.intercept("GET", "https://viacep.com.br/ws/01310100/json/", {
        statusCode: 200,
        body: {
          cep: "01310-100",
          logradouro: "Avenida Paulista",
          bairro: "Bela Vista",
          localidade: "São Paulo",
          uf: "SP",
        },
      }).as("getCep");

      cy.contains("button", "Cliente").click();
      cy.get(".modal").should("be.visible");

      cy.get(".modal").contains("label", "Tipo").find("select").select("PJ");
      cy.get(".modal").contains("label", "CPF/CNPJ").find("input").type("11222333000181");
      cy.wait("@getCnpj");

      cy.get(".modal")
        .contains("label", "Nome/Razão social")
        .find("input")
        .should("have.value", "ELÉTRICA SÃO PAULO LTDA");

      cy.get(".modal").contains("label", "CEP").find("input").type("01310100");
      cy.wait("@getCep");

      cy.get(".modal").contains("label", "Rua").find("input").should("have.value", "Avenida Paulista");
      cy.get(".modal").contains("label", "Número").find("input").type("1000");

      cy.contains("button", "Salvar cliente").click();
      cy.get(".notice").should("contain.text", "Cliente salvo");
    });

    it("CT-008, CT-009, CT-010, CT-011 [RF-05 a RF-08]: Orçamento com kit inteligente, lista do cliente e abatimento de visita", () => {
      cy.contains("button.nav-item", "Novo orçamento").click();

      cy.contains("label", "Projeto").find("input").type("Quadro Bifásico Residencial");
      cy.contains("label", "Ambiente").find("input").clear().type("Lavanderia");

      // Adiciona serviço com kit (Instalação de Tomada 20A = R$ 95 + 1 Tomada R$ 10 + 3m Cabo R$ 30)
      cy.contains("label", "Buscar serviço/material").find("input").type("Tomada 20A");
      cy.get(".suggestions button").first().click();

      // Verifica expansão do kit (3 linhas)
      cy.get(".quote-item").should("have.length", 3);

      // Altera quantidade do serviço para 2 e valida recálculo proporcional do kit (CT-009)
      cy.get(".quote-item").first().find("input[type='number']").clear().type("2");
      // Serviços: 190,00 | Materiais: 80,00 | Total: 270,00
      cy.get(".totals").should("contain.text", "190,00");
      cy.get(".totals").should("contain.text", "80,00");
      cy.get(".totals").should("contain.text", "270,00");

      // CT-010: Troca modalidade para "Cliente compra" -> Materiais cobrados vão a zero
      cy.contains("label", "Material").find("select").select("LISTA_COMPRAS_CLIENTE");
      cy.get(".totals").should("contain.text", "0,00");

      // CT-011: Visita técnica de R$ 70 com abatimento marcado
      cy.contains("label", "Visita técnica").find("input").clear().type("70");
      cy.contains("label", "Abater visita").find("input[type='checkbox']").check();
      cy.get(".totals").should("contain.text", "190,00");

      cy.contains("button", "Salvar orçamento").click();
      cy.get(".notice").should("contain.text", "criado");
    });

    it("CT-013 [RF-10]: Aprovação pública de orçamento via URL /aprovar/:token", () => {
      cy.request("GET", `${API_URL}/orcamentos`).then((res) => {
        const token = res.body.items[0].token_aprovacao_publica;
        cy.visit(`${APP_URL}/aprovar/${token}`);

        cy.contains("h1", "Aprovação de orçamento").should("be.visible");
        cy.window().then((win) => cy.stub(win, "alert").as("alertBox"));

        cy.contains("button", "Aprovar orçamento").click();
        cy.get("@alertBox").should("have.been.calledWith", "Orçamento aprovado");
      });
    });

    it("CT-030 [RF-18]: Responsividade Mobile (375x812) - Navegação e formulários funcionais", () => {
      cy.viewport(375, 812);
      cy.contains("h1", "Visão geral").should("be.visible");

      // Abre modal de cadastro rápido no mobile e verifica usabilidade dos campos
      cy.contains("button", "Cliente").click();
      cy.get(".modal").should("be.visible");
      cy.get(".modal").contains("label", "Nome/Razão social").find("input").type("Cliente Mobile QA").should("have.value", "Cliente Mobile QA");
      cy.get(".modal .panel-head button").click();
    });
  });

  // =========================================================================
  // CENÁRIOS NEGATIVOS DE INTERFACE E INTEGRAÇÃO
  // =========================================================================
  describe("Cenários Negativos - Tratamento de Erros no Frontend", () => {
    it("Negativo Login [RF-20]: Deve bloquear acesso com credenciais inválidas", () => {
      cy.visit(APP_URL);
      cy.contains("label", "Email").find("input").clear().type("invasor@cristianose.local");
      cy.contains("label", "Senha").find("input").type("123456");
      cy.contains("button", "Entrar").click();

      cy.get(".notice").should("contain.text", "Credenciais demo inválidas");
    });

    it("CT-019 [RF-04]: Deve tratar CEP inexistente (ViaCEP erro: true) sem preencher dados incorretos", () => {
      fazerLogin();

      cy.intercept("GET", "https://viacep.com.br/ws/99999999/json/", {
        statusCode: 200,
        body: { erro: true },
      }).as("cepInvalido");

      cy.contains("button", "Cliente").click();
      cy.get(".modal").contains("label", "CEP").find("input").type("99999999");
      cy.wait("@cepInvalido");

      // Campos de endereço devem permanecer vazios e a aplicação utilizável
      cy.get(".modal").contains("label", "Rua").find("input").should("have.value", "");
      cy.get(".modal").contains("label", "Cidade").find("input").should("have.value", "");
    });

    it("CT-022 [RF-10]: Deve exibir alerta de erro ao tentar aprovar orçamento com token público inválido", () => {
      cy.visit(`${APP_URL}/aprovar/token-invalido-teste-qa`);
      cy.window().then((win) => cy.stub(win, "alert").as("alertErro"));

      cy.contains("button", "Aprovar orçamento").click();
      cy.get("@alertErro").should("have.been.calledWith", "Token inválido");
    });

    it("CT-025 [RF-16]: Deve exibir notificação visual ao tentar agendar horário conflitante na Agenda", () => {
      fazerLogin();
      cy.contains("button.nav-item", "Agenda").click();

      // Simula resposta de conflito do servidor ao tentar agendar
      cy.intercept("POST", `${API_URL}/agenda`, {
        statusCode: 400,
        body: { erro: "Conflito de agenda para este técnico" },
      }).as("postAgendaConflito");

      cy.get(".schedule-form select").eq(0).select(1);
      cy.get(".schedule-form select").eq(1).select(1);
      cy.get(".schedule-form input[type='datetime-local']").eq(0).type("2026-12-25T10:00");
      cy.get(".schedule-form input[type='datetime-local']").eq(1).type("2026-12-25T11:00");

      cy.contains("button", "Agendar").click();
      cy.wait("@postAgendaConflito");

      cy.get(".notice").should("contain.text", "Conflito de agenda para este técnico");
    });
  });
});