const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const express = require("express");
const cors = require("cors");
const queryRoutes = require("./routes/query");
const app = express();

app.use(cors());
app.use(express.json());
app.use('/api', queryRoutes);


const PORT = process.env.PORT || 5000;




app.get("/", (req, res) => {
    res.send("ClinicalQuery API running");
});



app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});
