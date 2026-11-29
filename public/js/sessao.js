function salvarSessao(id, nome, email, cargo) {
    if (id == null || !String(id).trim() || !nome || !email
        || (cargo !== "ADMIN" && cargo !== "GESTOR" && cargo !== "ANALISTA")) {
        sessionStorage.clear()
        throw new Error("Dados de sessão inválidos.")
    }

    sessionStorage.clear()
    sessionStorage.setItem("idUsuario", id)
    sessionStorage.setItem("nomeUsuario", nome)
    sessionStorage.setItem("emailUsuario", email)
    sessionStorage.setItem("cargoUsuario", cargo)
}

function verificarSessao() {
    const cargo = sessionStorage.getItem("cargoUsuario")
    return !!sessionStorage.getItem("idUsuario")
        && !!sessionStorage.getItem("nomeUsuario")
        && !!sessionStorage.getItem("emailUsuario")
        && (cargo === "ADMIN" || cargo === "GESTOR" || cargo === "ANALISTA")
}

function obterPaginaInicial() {
    switch (sessionStorage.getItem("cargoUsuario")) {
        case "ADMIN": return "cadastroEmpresa.html"
        case "GESTOR": return "hubGestor.html"
        case "ANALISTA": return "dashboardPrincipalAnalista.html"
        default: return "login.html"
    }
}

function podeAcessarPagina(pagina) {
    const cargo = sessionStorage.getItem("cargoUsuario")
    switch (pagina) {
        case "cadastroEmpresa.html": return cargo === "ADMIN"
        case "empresasCadastradas.html": return cargo === "ADMIN"
        case "editarEmpresa.html": return cargo === "ADMIN"
        case "cadastroFuncionario.html": return cargo === "GESTOR"
        case "dashboardRelatorios.html": return cargo === "GESTOR"
        case "billingInfraestrutura.html": return cargo === "ADMIN"
        case "gerenciarFuncionario.html": return cargo === "GESTOR"
        case "gerenciarAeronave.html": return cargo === "GESTOR"
        case "EditarUsuario.html": return cargo === "GESTOR"
        case "cadastroAeronave.html": return cargo === "GESTOR"
        case "cadastroFmc.html": return cargo === "GESTOR"
        case "relatorioGestor.html": return cargo === "GESTOR"
        case "verRelatorioGestor.html": return cargo === "GESTOR"
        case "dashboardGeral.html": return cargo === "GESTOR"
        case "hubGestor.html": return cargo === "GESTOR"
        case "cadastroRelatorio.html": return cargo === "ANALISTA"
        case "dashboardPrincipalAnalista.html":
        case "telaAnalista.html": return cargo === "ANALISTA"
        default: return false
    }
}

function preencherPerfil() {
    const nome = sessionStorage.getItem("nomeUsuario")
    const cargo = sessionStorage.getItem("cargoUsuario")
    const saudacao = document.getElementById("bUsuario")
    const nomePerfil = document.getElementById("userNameDisplay")
    const cargoPerfil = document.getElementById("userRoleDisplay")
    const avatar = document.getElementById("userAvatar")

    if (saudacao) saudacao.textContent = nome
    if (nomePerfil) nomePerfil.textContent = nome
    if (cargoPerfil) cargoPerfil.textContent = cargo
    if (avatar) {
        avatar.textContent = nome.trim().split(/\s+/).slice(0, 2)
            .map(parte => parte[0]).join("").toUpperCase()
    }
}

function atualizarMenu() {
    const marca = document.querySelector('.sidebarBrand')
    if (marca) marca.setAttribute("href", obterPaginaInicial())

    const menu = document.querySelector('.sidebarNav')
    if (menu && sessionStorage.getItem("cargoUsuario") === "GESTOR") {
        const pagina = window.location.pathname.split("/").pop()
        const paginasRelacionadas = {
            "verRelatorioGestor.html": "relatorioGestor.html",
            // Cadastros e gestão de funcionários ficam só no Hub
            "cadastroAeronave.html": "hubGestor.html",
            "cadastroFmc.html": "hubGestor.html",
            "cadastroFuncionario.html": "hubGestor.html",
            "gerenciarFuncionario.html": "hubGestor.html",
            "EditarUsuario.html": "hubGestor.html"
        }
        const paginaAtiva = paginasRelacionadas[pagina] || pagina
        const itens = [
            { pagina: "hubGestor.html", nome: "Hub", icone: "bi-house" },
            { pagina: "dashboardGeral.html", nome: "Dashboard", icone: "bi-grid-1x2" },
            { pagina: "gerenciarAeronave.html", nome: "Gerenciamento de aeronaves", icone: "bi-airplane", id: "itemGerenciarAeronave" },
            { pagina: "relatorioGestor.html", nome: "Relatórios", icone: "bi-file-earmark-text", id: "itemRelatorios" }
        ]

        menu.setAttribute("aria-label", "Menu principal")
        menu.innerHTML = itens.map(item => {
            const ativo = item.pagina === paginaAtiva
            return `
                <a href="${item.pagina}" class="navItem${ativo ? ' active' : ''}"${item.id ? ` id="${item.id}"` : ''}${ativo ? ' aria-current="page"' : ''}>
                    <i class="bi ${item.icone} navIcon" style="font-size: 18px" aria-hidden="true"></i>
                    <span>${item.nome}</span>
                </a>`
        }).join("")
    }

    for (const item of document.querySelectorAll('.sidebarNav .navItem.disabled')) {
        item.remove()
    }

    const links = document.querySelectorAll('.sidebarNav a[href]')
    for (const link of links) {
        let pagina = link.getAttribute("href").split("/").pop()
        if (sessionStorage.getItem("cargoUsuario") === "GESTOR"
            && pagina === "dashboardPrincipalAnalista.html") {
            pagina = "dashboardGeral.html"
            link.setAttribute("href", pagina)
        }
        if (!podeAcessarPagina(pagina)) link.remove()
    }
}

function validarSessao() {
    if (!verificarSessao()) {
        limparSessao()
        return false
    }

    const pagina = window.location.pathname.split("/").pop()
    if (!podeAcessarPagina(pagina)) {
        window.location.replace(obterPaginaInicial())
        return false
    }

    preencherPerfil()
    atualizarMenu()
    return true
}

function limparSessao() {
    sessionStorage.clear()
    window.location.replace("login.html")
}

function mostrarErroPainel(mensagem) {
    const painel = document.querySelector(".appLayout main")
    let aviso = painel.querySelector(".painelAviso")

    if (!aviso) {
        aviso = document.createElement("div")
        aviso.className = "painelAviso"

        const texto = document.createElement("p")
        texto.setAttribute("role", "alert")

        const fechar = document.createElement("button")
        fechar.type = "button"
        fechar.setAttribute("aria-label", "Dispensar aviso")
        fechar.textContent = "×"
        fechar.addEventListener("click", () => aviso.remove())

        aviso.append(texto, fechar)
        painel.prepend(aviso)
    }

    aviso.querySelector("[role='alert']").textContent = mensagem
    aviso.scrollIntoView({ block: "nearest" })
}

function aguardar() {
    var divAguardar = document.getElementById("divAguardar")
    divAguardar.style.display = "flex"
}

function finalizarAguardar(texto) {
    var divAguardar = document.getElementById("divAguardar")
    divAguardar.style.display = "none"

    var divErrosLogin = document.getElementById("divErrosLogin")
    if (texto) {
        divErrosLogin.style.display = "flex"
        divErrosLogin.innerHTML = texto
    }
}
