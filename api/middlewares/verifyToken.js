const jwt = require('jsonwebtoken');

const verifytoken = (req, res, next) => {
    // console.log(req.headers.authorization);
    if (!req.headers.authorization) {
        return res.status(401).send({ message: "unauthorized access" });
    }
    const authorization = req.headers.authorization || '';
    if (!authorization.startsWith('Bearer ')) {
        return res.status(401).send({ message: 'unauthorized access' });
    }
    // it send token like this we don't need first word bearer
    //Bearer+" "+token
    const token = authorization.split(' ')[1];
    if (!token) {
        return res.status(401).send({ message: 'token is invalid' });
    }

    jwt.verify(token, process.env.ACCESS_TOKEN_SECRET, (err, decoded) => {
        if (err) {
            return res.status(401).send({ message: 'token is invalid' });
        }
        req.decoded = decoded;
        next();
    });
}

module.exports = verifytoken;