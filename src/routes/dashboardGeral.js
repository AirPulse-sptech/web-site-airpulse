var express = require("express")
var router = express.Router()

var dashboardGeralController = require("../controllers/dashboardGeralController")

router.get("/visaoGeral/:idFuncionario", function (req, res) {
    dashboardGeralController.buscarVisaoGeral(req, res)
})

module.exports = router