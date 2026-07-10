const exspress = require('express');
const router = exspress.Router();
const Menu = require('../model/Menu');

const menuController = require("../controllers/menuControllers");


// get all menu items
router.get('/', menuController.getAllMenuItems);

//get single menu item
router.get('/:id', menuController.singleMenuItem)

// post menu item
router.post('/', menuController.postMenuItem)

// update menu item
router.patch('/:id', menuController.updateMenuItem)

// delete menu item
router.delete('/:id', menuController.deleteMenuItem)

module.exports = router;