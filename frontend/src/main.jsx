import React from 'react';
import ReactDOM from 'react-dom/client';
import { Provider } from 'react-redux';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { store } from './store';
import App from './App.jsx';
import './styles.css';

import { http } from './api/http';
import { resume, logout } from './store/authSlice';

async function start() {
  if (sessionStorage.getItem('token')) {
    try {
      const { data } = await http.get('/auth/me');
      store.dispatch(resume(data));
    } catch {
      store.dispatch(logout());
    }
  }
  render();
}

function render() {
  ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Provider store={store}>
      <BrowserRouter>
        <App />
        <Toaster position="top-right" toastOptions={{ style: { fontFamily: 'Manrope, sans-serif', fontSize: 14 } }} />
      </BrowserRouter>
    </Provider>
  </React.StrictMode>
);

}
start();
