const statusFrota = (() => {
    const nomes = { normal: "Normal", atencao: "Atenção", critico: "Crítico", semDados: "Sem dados" };
    const cores = { normal: "#16a34a", atencao: "#f97316", critico: "#e11d48", semDados: "#dce7f3" };
    const periodoPadrao = 24;
    const fuso = "America/Sao_Paulo";

    function url(idFuncionario, periodo = periodoPadrao) {
        return `/dashboardGeral/visaoGeral/${encodeURIComponent(idFuncionario)}?periodo=${periodo}`;
    }

    function resumir(aeronaves) {
        const contagem = { normal: 0, atencao: 0, critico: 0, semDados: 0 };
        for (const aeronave of aeronaves) {
            const estado = Object.hasOwn(contagem, aeronave.status) ? aeronave.status : "semDados";
            contagem[estado]++;
        }

        const total = aeronaves.length;
        const fatias = Object.entries(contagem).map(([estado, quantidade]) => ({
            nome: nomes[estado],
            cor: cores[estado],
            quantidade,
            percentual: total ? Math.round(quantidade / total * 100) : 0
        }));
        return { contagem, total, fatias };
    }

    function desenhar(canvas, fatias) {
        return new Chart(canvas, {
            type: "pie",
            data: {
                labels: fatias.map(fatia => fatia.nome),
                datasets: [{
                    data: fatias.map(fatia => fatia.quantidade),
                    backgroundColor: fatias.map(fatia => fatia.cor),
                    borderWidth: 0
                }]
            },
            options: { plugins: { legend: { display: false } }, animation: { duration: 300 } }
        });
    }

    function formatarDataHora(iso) {
        return iso ? new Date(iso).toLocaleString("pt-BR", {
            timeZone: fuso, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit"
        }) : "—";
    }

    return { nomes, periodoPadrao, fuso, url, resumir, desenhar, formatarDataHora };
})();
