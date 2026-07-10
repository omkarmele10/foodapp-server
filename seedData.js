const mongoose = require("mongoose");
const Menu = require("./api/model/Menu"); // Update the path
const express = require('express');
const app = express();
const cors = require('cors');
const port = process.env.PORT || 3000;
const jwt = require('jsonwebtoken');
require('dotenv').config();


app.use(cors());
app.use(express.json())


mongoose.connect(`mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASSWORD}@cluster0.4hcqqqj.mongodb.net/foodappdb?appName=Cluster0`)
const menuItems = [
    {
        "name": "Rainbow salad",
        "recipe": "Lettuce, cabbage, carrots, beetroot, corn",
        "image": "https://images.unsplash.com/photo-1540420773420-3366772f4999?w=500&auto=format&fit=crop",
        "category": "salad",
        "price": 199
    },
    {
        "name": "Masala Oats",
        "recipe": "Oats, vegetables, Indian spices",
        "image": "https://i.ibb.co/N2wd026p/masala-Ots.png",
        "category": "salad",
        "price": 149
    }, {
        "name": "Tomato Basil Soup",
        "recipe": "Tomatoes, basil, garlic",
        "image": "https://i.ibb.co/fG8k8brZ/item1.png",
        "category": "soups",
        "price": 139
    },
    {
        "name": "Sweet Corn Soup",
        "recipe": "Corn, vegetables, herbs",
        "image": "https://i.ibb.co/Tx42VMY5/item2.png",
        "category": "soups",
        "price": 149
    },
    {
        "name": "Spinach Corn Sandwich",
        "recipe": "Whole wheat bread, spinach, corn, cheese",
        "image": "https://i.ibb.co/Rpw1btGJ/item3.png",
        "category": "salad",
        "price": 179
    },


    {
        "name": "Peanut Butter Banana Toast",
        "recipe": "Whole wheat bread, peanut butter, banana",
        "image": "https://i.ibb.co/5xM6rjdn/item4.png",
        "category": "desserts",
        "price": 169
    },
    {
        "name": "Baked Sweet Potato Fries",
        "recipe": "Sweet potato, herbs, olive oil",
        "image": "https://i.ibb.co/gMdGfbyW/pot.png",
        "category": "salad",
        "price": 140
    }, {
        "name": "Paneer Tikka salad",
        "recipe": "Grilled paneer, lettuce, cucumber, tomato, onion, mint dressing",
        "image": "https://i.ibb.co/Lh0s6v06/veg.png",
        "category": "salad",
        "price": 229
    }, {
        "name": "Avocado & Seasoned salad",
        "recipe": "Sliced avocado, romaine lettuce, kale, bell pepper rings, croutons",
        "image": "https://i.ibb.co/xKVXsYr3/img2.png", // Image 2
        "category": "salad",
        "price": 289
    }, {
        "name": "Idli Sambar",
        "recipe": "Rice idli, lentil sambar, coconut chutney",
        "image": "https://i.ibb.co/K8hKjt0/idli.png",
        "category": "soups",
        "price": 159
    }
]

async function seedDB() {
    try {
        await Menu.insertMany(menuItems);
        console.log("Menu seeded successfully!");
    } catch (err) {
        console.error(err);
    } finally {
        mongoose.connection.close();
    }
}

seedDB();