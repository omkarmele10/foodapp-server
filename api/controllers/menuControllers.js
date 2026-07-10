const Menu = require("../model/Menu")

const getAllMenuItems = async (req, res) => {
    try {
        const menus = await Menu.find({}).sort({ createdAt: -1 });
        res.status(200).json(menus);

    } catch (error) {
        res.status(500).json({ message: error.message })
    }
}
// post a new mentu item
const postMenuItem = async (req, res) => {
    const newItem = req.body;
    try {
        const result = await Menu.create(newItem);
        res.status(200).json(result);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
}
// delete a new mentu item
const deleteMenuItem = async (req, res) => {
    const menuId = req.params.id;
    try {
        const deletedItem = await Menu.findByIdAndDelete(menuId);
        if (!deletedItem) return res.status(404).json({ message: "menu item is not found" });
        res.status(200).json(res);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
}
// get a single mentu item
const singleMenuItem = async (req, res) => {
    const menuId = req.params.id;
    try {
        const Item = await Menu.findById(menuId);
        if (!Item) return res.status(404).json({ message: "menu item is not found" });
        res.status(200).json(Item);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
}
// update a mentu item
const updateMenuItem = async (req, res) => {
    const menuId = req.params.id;
    const { id, name, recipe, image, category, price } = req.body;

    try {
        const updatedMenu = await Menu.findByIdAndUpdate(menuId, { name, recipe, image, category, price }, {
            new: true, runValidators: true
        });
        if (!updatedMenu) return res.status(404).json({ message: "menu item is not found" });
        res.status(200).json(updatedMenu);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
}
module.exports = { getAllMenuItems, postMenuItem, deleteMenuItem, singleMenuItem, updateMenuItem }