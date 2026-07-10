const express = require('express');
const router = express.Router();
const verifytoken = require("../middlewares/verifyToken");
const verifyAdmin = require("../middlewares/verifyAdmin");

const userController = require('../controllers/userController')


router.get('/', verifytoken, verifyAdmin, userController.getAllUser);
router.post('/', verifytoken, userController.createUser);
router.delete('/:id', verifytoken, verifyAdmin, userController.deleteUser);
router.get('/admin/:email', verifytoken, userController.getAdmin);
router.patch('/admin/:id', verifytoken, verifyAdmin, userController.makeAdmin);

module.exports = router;