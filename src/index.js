import React from "react";
import ReactDOM from "react-dom";
import "./index.css";
import App from "./App";
import * as serviceWorker from "./serviceWorker";
import { GameProvider } from "./components/GameProvider";
import { WalletProvider } from "./components/WalletProvider";
import { BrowserRouter as Router, Redirect, Route, Switch } from "react-router-dom";
import SignIn from "./components/sign-in/SignIn";
ReactDOM.render(
  <React.StrictMode>
    <Router>
      <WalletProvider>
        <GameProvider>
          <Switch>
            <Route exact path="/" component={SignIn} />
            <Route path="/game" component={App} />
            <Redirect to="/" />
          </Switch>
        </GameProvider>
      </WalletProvider>
    </Router>
  </React.StrictMode>,
  document.getElementById("root")
);

// If you want your app to work offline and load faster, you can change
// unregister() to register() below. Note this comes with some pitfalls.
// Learn more about service workers: https://bit.ly/CRA-PWA
serviceWorker.unregister();
