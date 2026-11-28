require("dotenv").config()

var express = require("express")
var cors = require("cors")
var path = require("path")
var portaApp = process.env.APP_PORT
var hostApp = process.env.APP_HOST

var app = express()

var indexRouter = require("./src/routes/index")
var usuarioRouter = require("./src/routes/usuario")
var empresasRouter = require("./src/routes/empresas")
var aeronaveRouter = require("./src/routes/aeronave")
var computadorRouter = require("./src/routes/computador")
var relatorioRouter = require("./src/routes/relatorio")
var relatorioGestorRouter = require("./src/routes/relatorioGestor")
var dashboardRelatorioRouter = require("./src/routes/dashboardRelatorio")
var gerenciarAeronaveRouter = require("./src/routes/gerenciarAeronave")
var custosAwsRouter = require("./src/routes/custosAws")
var dashboardAnalistaRouter = require("./src/routes/dashboardAnalista")
var hubGestorRouter = require("./src/routes/hubGestor")
var dashboardGeralRouter = require("./src/routes/dashboardGeral")

app.use(express.json())
app.use(express.urlencoded({ extended: false }))
app.use(express.static(path.join(__dirname, "public")))

app.use(cors())

app.use("/", indexRouter)
app.use("/usuario", usuarioRouter)
app.use("/empresas", empresasRouter)
app.use("/aeronave", aeronaveRouter)
app.use("/computador", computadorRouter)
app.use("/relatorio", relatorioRouter)
app.use("/relatorio", relatorioGestorRouter)
app.use("/dashboardRelatorio", dashboardRelatorioRouter)
app.use("/gerenciarAeronave", gerenciarAeronaveRouter)
app.use("/custos", custosAwsRouter)
app.use("/dashboardAnalista", dashboardAnalistaRouter)
app.use("/hubGestor", hubGestorRouter)
app.use("/dashboardGeral", dashboardGeralRouter) // novo

app.listen(portaApp, function () {
    console.log(`
    █████╗ ██╗██████╗ ██████╗ ██╗   ██╗██╗     ███████╗███████╗███████╗
   ██╔══██╗██║██╔══██╗██╔══██╗██║   ██║██║     ██╔════╝██╔════╝██╔════╝
   ███████║██║██████╔╝██████╔╝██║   ██║██║     ███████╗█████╗  █████╗
   ██╔══██║██║██╔══██╗██╔═══╝ ██║   ██║██║     ╚════██║██╔══╝  ██╔══╝
   ██║  ██║██║██║  ██║██║     ╚██████╔╝███████╗███████║███████╗███████╗
   ╚═╝  ╚═╝╚═╝╚═╝  ╚═╝╚═╝      ╚═════╝ ╚══════╝╚══════╝╚══════╝╚══════╝

                                   __|__
                            |--O----(_)----O--|
    \n\n\n                                                                                                 
    Servidor do seu site já está rodando! Acesse o caminho a seguir para visualizar .: http://${hostApp}:${portaApp} :. \n\n
    ("Ambiente: " + (process.env.AMBIENTE_PROCESSO || "não definido")) \n\n
    \tSe .:desenvolvimento:. você está se conectando ao banco local. \n
    \tSe .:producao:. você está se conectando ao banco remoto. \n\n
    \t\tPara alterar o ambiente, comente ou descomente as linhas 1 ou 2 no arquivo 'app.js'\n\n`)
})
