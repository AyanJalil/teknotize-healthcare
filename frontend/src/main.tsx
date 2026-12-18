import ReactDOM from 'react-dom/client';
import { BrowserRouter as Router } from 'react-router-dom';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import App from './App';
import './css/style.css';

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <Router>
    <App />
    <ToastContainer
      position="bottom-right"
      autoClose={4000}
      limit={3}
      newestOnTop
      closeOnClick
      pauseOnHover
      theme="light"
    />
  </Router>,
);
