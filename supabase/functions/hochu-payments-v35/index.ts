// Обработчик запросов — в payment-handler.mjs: чистый код без Deno, его отказы проверяет supabase/tests/payments_v144_test.mjs
// (новый аудит, п. 532). Вход проверяется там же: Authorization пользователя сверяется с Supabase Auth, заказ — с его владельцем.
import {paymentHandler} from './payment-handler.mjs';
// 164.3.88 (аудит, п. 095): заголовки CORS ставит обёртка — отвечаем только адресам сайта, «*» убран.
import {serveWithCors} from '../_shared/cors.ts';
serveWithCors(paymentHandler((name:string)=>Deno.env.get(name)),{'Cache-Control':'no-store'});
