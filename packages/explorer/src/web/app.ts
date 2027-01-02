import { mount } from 'svelte';
import App from './App.svelte';
import './copy.js';

mount(App, { target: document.getElementById('app')! });
