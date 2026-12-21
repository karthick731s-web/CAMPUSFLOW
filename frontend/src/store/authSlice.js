import { createSlice } from '@reduxjs/toolkit';
import { api } from '../api/apiSlice';

localStorage.removeItem('token');
localStorage.removeItem('user');
sessionStorage.removeItem('user');

const authSlice = createSlice({
  name: 'auth',
  initialState: { token: null, user: null },
  reducers: {
    resume(state, { payload }) {
      state.token = sessionStorage.getItem('token');
      state.user = payload;
    },
    logout(state) {
      state.token = null;
      state.user = null;
      sessionStorage.removeItem('token');
      sessionStorage.removeItem('user');
    },
  },
  extraReducers: (builder) => {
    const saveAuth = (state, { payload }) => {
      state.token = payload.token;
      state.user = payload.user;
      sessionStorage.setItem('token', payload.token);
    };
    builder.addMatcher(api.endpoints.login.matchFulfilled, saveAuth);
    builder.addMatcher(api.endpoints.register.matchFulfilled, saveAuth);
  },
});

export const { logout, resume } = authSlice.actions;
export default authSlice.reducer;
