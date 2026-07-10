const express = require('express');
const Carts = require("../model/Carts");
const router = express.Router();

const cartController = require('../controllers/cartController');
const verifyToken = require('../middlewares/verifyToken');

router.get('/', verifyToken, cartController.getCartByEmail);
router.post('/', cartController.addToCart);
router.delete('/:id', cartController.deleteCart);
router.put('/:id', cartController.updateCart);
router.put('/:id', cartController.getSingleCart);// i don't know why mam created it 

module.exports = router;